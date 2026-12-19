"""Platform owner (super admin) API: /api/platform/... Sees every store, buyer and seller."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..auth import superadmin
from ..config import settings
from ..db import get_db
from ..models import (
    Booking, BookingStatus, Customer, Order, OrderStatus, Product, ProductStatus, Store, StoreMember,
    SupportTicket, TicketStatus, User,
)

router = APIRouter(prefix="/api/platform", tags=["platform admin"], dependencies=[Depends(superadmin)])

S = OrderStatus
SOLD = [S.paid, S.picking, S.packed, S.shipped, S.ready_for_pickup, S.delivered]


def per_store(db: Session, column, *where):
    """{store_id: value} for an aggregate grouped by store."""
    return dict(db.execute(select(column.table.c.store_id, func.coalesce(func.sum(column), 0) if column.key.endswith("pence")
                                  else func.count()).where(*where).group_by(column.table.c.store_id)).all())


@router.get("/overview")
def overview(db: Session = Depends(get_db), days: int = Query(30, ge=1, le=365)):
    since = datetime.now(timezone.utc) - timedelta(days=days)
    sold = [Order.status.in_(SOLD)]
    recent = [*sold, Order.created_at >= since]

    sales_all = per_store(db, Order.total_pence, *sold)
    sales_recent = per_store(db, Order.total_pence, *recent)
    orders_recent = per_store(db, Order.id, *recent)
    products = per_store(db, Product.id, Product.status == ProductStatus.active)
    customers = per_store(db, Customer.id)
    bookings = per_store(db, Booking.id, Booking.created_at >= since)
    owners = dict(db.execute(select(StoreMember.store_id, User.email).join(User, User.id == StoreMember.user_id)
                             .where(StoreMember.role == "owner")).all())

    fee = settings.platform_fee_bps / 10_000
    ranking = sorted((
        {"id": s.id, "slug": s.slug, "name": s.name, "template": s.template.value, "owner_email": owners.get(s.id, ""),
         "created_at": s.created_at, "sales_pence": sales_recent.get(s.id, 0), "sales_all_time_pence": sales_all.get(s.id, 0),
         "orders": orders_recent.get(s.id, 0), "products": products.get(s.id, 0), "customers": customers.get(s.id, 0),
         "bookings": bookings.get(s.id, 0), "commission_pence": round(sales_recent.get(s.id, 0) * fee)}
        for s in db.scalars(select(Store))), key=lambda r: (-r["sales_pence"], -r["orders"], r["name"]))
    for i, r in enumerate(ranking, 1):
        r["rank"] = i

    total_recent = sum(sales_recent.values())
    return {
        "days": days,
        "totals": {
            "stores": len(ranking),
            "sellers": db.scalar(select(func.count(func.distinct(StoreMember.user_id)))) or 0,
            "buyers": db.scalar(select(func.count(Customer.id))) or 0,
            "products": sum(products.values()),
            "orders": sum(orders_recent.values()),
            "sales_pence": total_recent,
            "sales_all_time_pence": sum(sales_all.values()),
            "commission_pence": round(total_recent * fee),
            "pending_bookings": db.scalar(select(func.count()).where(Booking.status == BookingStatus.requested)) or 0,
            "open_questions": db.scalar(select(func.count()).where(SupportTicket.status == TicketStatus.open)) or 0,
        },
        "commission_percent": settings.platform_fee_bps / 100,
        "ranking": ranking,
    }


@router.get("/activity")
def activity(db: Session = Depends(get_db), limit: int = Query(40, ge=1, le=200)):
    """What's happening between buyers and sellers, newest first: orders, bookings and questions."""
    names = dict(db.execute(select(Store.id, Store.name)).all())
    items = []
    for o, c in db.execute(select(Order, Customer).join(Customer, Customer.id == Order.customer_id)
                           .order_by(Order.created_at.desc()).limit(limit)).all():
        items.append({"kind": "order", "at": o.created_at, "store": names.get(o.store_id, ""), "buyer": c.name or c.email,
                      "summary": f"Order #{o.number}", "status": o.status.value, "amount_pence": o.total_pence})
    for b in db.scalars(select(Booking).order_by(Booking.created_at.desc()).limit(limit)):
        items.append({"kind": "booking", "at": b.created_at, "store": names.get(b.store_id, ""), "buyer": b.name,
                      "summary": f"Booking{': ' + b.product_title if b.product_title else ''}", "status": b.status.value,
                      "amount_pence": None})
    for t in db.scalars(select(SupportTicket).order_by(SupportTicket.created_at.desc()).limit(limit)):
        items.append({"kind": "question", "at": t.created_at, "store": names.get(t.store_id, ""), "buyer": t.name or t.email,
                      "summary": t.subject, "status": t.status.value, "amount_pence": None})
    items.sort(key=lambda x: x["at"], reverse=True)
    return items[:limit]


@router.get("/sellers")
def sellers(db: Session = Depends(get_db)):
    rows = db.execute(select(User, func.count(StoreMember.id)).outerjoin(StoreMember, StoreMember.user_id == User.id)
                      .group_by(User.id).order_by(User.created_at.desc())).all()
    return [{"id": u.id, "name": u.name, "email": u.email, "stores": n, "is_superadmin": u.is_superadmin,
             "joined": u.created_at} for u, n in rows]

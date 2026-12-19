"""Store admin API: /api/admin/{store_id}/... Every route requires store membership."""
from datetime import datetime, timedelta, timezone

import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..auth import store_member, store_owner
from ..db import get_db
from ..models import (
    Booking, BookingStatus, Category, Customer, Order, OrderItem, OrderStatus, Product, Promotion, ReturnRequest,
    ReturnStatus, ShippingRate, Store, SupportTicket, TicketStatus, Variant,
)
from ..schemas import (
    BestSeller, BookingOut, BookingUpdate, CategoryIn, CategoryOut, CustomerOut, DayTotal, FlagIn, InventoryRow, OrderOut,
    OrderSummary, Overview, PickIn, ProductIn, ProductOut, PromotionIn, PromotionOut, Report,
    ReturnOut, ReturnUpdate, ShippingRateIn, ShippingRateOut, StatusChange, StockAdjust,
    StoreOut, StoreSettings, TicketOut, TicketReply,
)
from ..services import add_event, change_status, refund, restock

router = APIRouter(prefix="/api/admin/{store_id}", tags=["admin"])

S = OrderStatus
REVENUE_STATUSES = [S.paid, S.picking, S.packed, S.shipped, S.ready_for_pickup, S.delivered]
TO_FULFIL = [S.paid, S.picking, S.packed]


def utcnow():
    return datetime.now(timezone.utc)


def commit(db: Session, conflict: str = "That already exists"):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(400, conflict)


def get_owned(db: Session, model, obj_id: int, store: Store):
    obj = db.get(model, obj_id)
    if not obj or obj.store_id != store.id:
        raise HTTPException(404, f"{model.__name__} not found")
    return obj


def inventory_rows(db: Session, store: Store, low_only: bool = False, q: str | None = None) -> list[InventoryRow]:
    stmt = select(Variant, Product).join(Product).where(Product.store_id == store.id, Product.status != "archived")
    if low_only:
        stmt = stmt.where(Variant.stock <= Variant.low_stock_threshold)
    if q:
        stmt = stmt.where(or_(Product.title.ilike(f"%{q}%"), Variant.sku.ilike(f"%{q}%")))
    rows = db.execute(stmt.order_by(Variant.stock.asc(), Product.title)).all()
    return [InventoryRow(variant_id=v.id, product_id=p.id, product_title=p.title, options=v.options, sku=v.sku,
                         stock=v.stock, low_stock_threshold=v.low_stock_threshold,
                         low=v.stock <= v.low_stock_threshold) for v, p in rows]


def order_query(store: Store):
    return select(Order).where(Order.store_id == store.id).options(selectinload(Order.customer))


# ---- Overview ---------------------------------------------------------------

@router.get("/overview", response_model=Overview)
def overview(store: Store = Depends(store_member), db: Session = Depends(get_db)):
    today = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

    def sales_since(since):
        return db.scalar(select(func.coalesce(func.sum(Order.total_pence), 0)).where(
            Order.store_id == store.id, Order.status.in_(REVENUE_STATUSES), Order.created_at >= since)) or 0

    return Overview(
        sales_today_pence=sales_since(today),
        sales_30d_pence=sales_since(utcnow() - timedelta(days=30)),
        orders_30d=db.scalar(select(func.count()).where(
            Order.store_id == store.id, Order.status.in_(REVENUE_STATUSES),
            Order.created_at >= utcnow() - timedelta(days=30))) or 0,
        to_fulfil=db.scalar(select(func.count()).where(
            Order.store_id == store.id, Order.status.in_(TO_FULFIL))) or 0,
        flagged_orders=db.scalars(order_query(store).where(Order.flagged).order_by(Order.created_at.desc()).limit(10)).all(),
        pending_orders=db.scalars(order_query(store).where(Order.status.in_(TO_FULFIL))
                                  .order_by(Order.created_at.asc()).limit(10)).all(),
        low_stock=inventory_rows(db, store, low_only=True)[:10],
        open_tickets=db.scalar(select(func.count()).where(
            SupportTicket.store_id == store.id, SupportTicket.status == TicketStatus.open)) or 0,
        open_returns=db.scalar(select(func.count()).where(
            ReturnRequest.store_id == store.id,
            ReturnRequest.status.in_([ReturnStatus.requested, ReturnStatus.approved, ReturnStatus.received]))) or 0,
        pending_bookings=db.scalar(select(func.count()).where(
            Booking.store_id == store.id, Booking.status == BookingStatus.requested)) or 0,
    )


# ---- Settings & shipping ----------------------------------------------------

@router.put("/settings", response_model=StoreOut)
def update_settings(data: StoreSettings, store: Store = Depends(store_owner), db: Session = Depends(get_db)):
    for k, v in data.model_dump().items():
        setattr(store, k, v)
    db.commit()
    return store


@router.get("/shipping", response_model=list[ShippingRateOut])
def list_shipping(store: Store = Depends(store_member), db: Session = Depends(get_db)):
    return db.scalars(select(ShippingRate).where(ShippingRate.store_id == store.id).order_by(ShippingRate.price_pence)).all()


@router.post("/shipping", response_model=ShippingRateOut, status_code=201)
def create_shipping(data: ShippingRateIn, store: Store = Depends(store_owner), db: Session = Depends(get_db)):
    rate = ShippingRate(**data.model_dump(), store_id=store.id)
    db.add(rate)
    db.commit()
    return rate


@router.put("/shipping/{rate_id}", response_model=ShippingRateOut)
def update_shipping(rate_id: int, data: ShippingRateIn, store: Store = Depends(store_owner), db: Session = Depends(get_db)):
    rate = get_owned(db, ShippingRate, rate_id, store)
    for k, v in data.model_dump().items():
        setattr(rate, k, v)
    db.commit()
    return rate


@router.delete("/shipping/{rate_id}", status_code=204)
def delete_shipping(rate_id: int, store: Store = Depends(store_owner), db: Session = Depends(get_db)):
    db.delete(get_owned(db, ShippingRate, rate_id, store))
    db.commit()


# ---- Categories -------------------------------------------------------------

@router.get("/categories", response_model=list[CategoryOut])
def list_categories(store: Store = Depends(store_member), db: Session = Depends(get_db)):
    return db.scalars(select(Category).where(Category.store_id == store.id)
                      .order_by(Category.position, Category.name)).all()


def check_parent(db: Session, store: Store, parent_id: int | None, self_id: int | None = None):
    if parent_id is None:
        return
    parent = get_owned(db, Category, parent_id, store)
    if parent.parent_id is not None and db.get(Category, parent.parent_id).parent_id is not None:
        raise HTTPException(400, "Categories can be nested at most three levels deep")
    node = parent
    while node:
        if node.id == self_id:
            raise HTTPException(400, "A category can't be inside itself")
        node = db.get(Category, node.parent_id) if node.parent_id else None


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(data: CategoryIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    check_parent(db, store, data.parent_id)
    cat = Category(**data.model_dump(), store_id=store.id)
    db.add(cat)
    commit(db, "A category with that URL already exists")
    return cat


@router.put("/categories/{cat_id}", response_model=CategoryOut)
def update_category(cat_id: int, data: CategoryIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    cat = get_owned(db, Category, cat_id, store)
    check_parent(db, store, data.parent_id, self_id=cat.id)
    for k, v in data.model_dump().items():
        setattr(cat, k, v)
    commit(db, "A category with that URL already exists")
    return cat


@router.delete("/categories/{cat_id}", status_code=204)
def delete_category(cat_id: int, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    cat = get_owned(db, Category, cat_id, store)
    if db.scalar(select(Category).where(Category.parent_id == cat.id)):
        raise HTTPException(400, "Move or delete its subcategories first")
    for p in db.scalars(select(Product).where(Product.category_id == cat.id)):
        p.category_id = cat.parent_id
    db.delete(cat)
    db.commit()


# ---- Products ---------------------------------------------------------------

@router.get("/products", response_model=list[ProductOut])
def list_products(store: Store = Depends(store_member), db: Session = Depends(get_db),
                  q: str | None = None, status: str | None = None, category_id: int | None = None):
    stmt = select(Product).where(Product.store_id == store.id).options(selectinload(Product.variants))
    if q:
        stmt = stmt.where(Product.title.ilike(f"%{q}%"))
    if status:
        stmt = stmt.where(Product.status == status)
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    return db.scalars(stmt.order_by(Product.created_at.desc())).all()


@router.get("/products/{product_id}", response_model=ProductOut)
def get_product(product_id: int, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    return get_owned(db, Product, product_id, store)


def apply_product(db: Session, store: Store, product: Product, data: ProductIn):
    if data.category_id is not None:
        get_owned(db, Category, data.category_id, store)
    for k, v in data.model_dump(exclude={"variants"}).items():
        setattr(product, k, v)
    existing = {v.id: v for v in product.variants}
    keep = []
    for vin in data.variants:
        fields = vin.model_dump(exclude={"id"})
        missing = set(product.option_names) - set(vin.options)
        if missing:
            raise HTTPException(400, f"Every variant needs a value for: {', '.join(sorted(missing))}")
        if vin.id is not None:
            if vin.id not in existing:
                raise HTTPException(400, f"Variant {vin.id} doesn't belong to this product")
            v = existing[vin.id]
            for k, val in fields.items():
                setattr(v, k, val)
        else:
            v = Variant(**fields)
        keep.append(v)
    # Variants referenced by past orders are kept (stock 0) so order history stays intact.
    for vid, v in existing.items():
        if v not in keep:
            if db.scalar(select(OrderItem.id).where(OrderItem.variant_id == vid).limit(1)):
                v.stock = 0
                keep.append(v)
    product.variants = keep


@router.post("/products", response_model=ProductOut, status_code=201)
def create_product(data: ProductIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    product = Product(store_id=store.id)
    db.add(product)
    apply_product(db, store, product, data)
    commit(db, "A product with that URL already exists")
    return product


@router.put("/products/{product_id}", response_model=ProductOut)
def update_product(product_id: int, data: ProductIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    product = get_owned(db, Product, product_id, store)
    apply_product(db, store, product, data)
    commit(db, "A product with that URL already exists")
    return product


@router.delete("/products/{product_id}", status_code=204)
def archive_product(product_id: int, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    get_owned(db, Product, product_id, store).status = "archived"
    db.commit()


# ---- Inventory --------------------------------------------------------------

@router.get("/inventory", response_model=list[InventoryRow])
def inventory(store: Store = Depends(store_member), db: Session = Depends(get_db),
              low_only: bool = False, q: str | None = None):
    return inventory_rows(db, store, low_only, q)


@router.patch("/inventory/{variant_id}", response_model=InventoryRow)
def adjust_stock(variant_id: int, data: StockAdjust, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    v = db.get(Variant, variant_id)
    if not v or v.product.store_id != store.id:
        raise HTTPException(404, "Variant not found")
    v.stock = data.stock
    if data.low_stock_threshold is not None:
        v.low_stock_threshold = data.low_stock_threshold
    db.commit()
    return InventoryRow(variant_id=v.id, product_id=v.product_id, product_title=v.product.title, options=v.options,
                        sku=v.sku, stock=v.stock, low_stock_threshold=v.low_stock_threshold,
                        low=v.stock <= v.low_stock_threshold)


# ---- Orders -----------------------------------------------------------------

@router.get("/orders", response_model=list[OrderSummary])
def list_orders(store: Store = Depends(store_member), db: Session = Depends(get_db),
                status: OrderStatus | None = None, flagged: bool | None = None, q: str | None = None,
                limit: int = Query(100, le=500)):
    stmt = order_query(store)
    if status:
        stmt = stmt.where(Order.status == status)
    if flagged is not None:
        stmt = stmt.where(Order.flagged == flagged)
    if q:
        stmt = stmt.join(Customer)
        stmt = stmt.where(or_(Customer.email.ilike(f"%{q}%"), Customer.name.ilike(f"%{q}%"),
                              Order.number == int(q) if q.isdigit() else False))
    return db.scalars(stmt.order_by(Order.created_at.desc()).limit(limit)).all()


def get_order(db: Session, store: Store, number: int) -> Order:
    order = db.scalar(select(Order).where(Order.store_id == store.id, Order.number == number))
    if not order:
        raise HTTPException(404, "Order not found")
    return order


@router.get("/orders/{number}", response_model=OrderOut)
def order_detail(number: int, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    return get_order(db, store, number)


@router.post("/orders/{number}/status", response_model=OrderOut)
def order_status(number: int, data: StatusChange, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    order = get_order(db, store, number)
    if data.status == S.packed and not all(i.picked for i in order.items):
        raise HTTPException(400, "Tick off every item on the pick list before marking it packed")
    if data.tracking_number is not None:
        order.tracking_number = data.tracking_number
    if data.status == S.shipped and not order.tracking_number:
        raise HTTPException(400, "Add a tracking number before marking it shipped")
    change_status(db, order, data.status, data.note, data.notify_customer)
    db.commit()
    return order


@router.post("/orders/{number}/pick", response_model=OrderOut)
def pick_item(number: int, data: PickIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    order = get_order(db, store, number)
    item = next((i for i in order.items if i.id == data.order_item_id), None)
    if not item:
        raise HTTPException(404, "Item not on this order")
    item.picked = data.picked
    if order.status == S.paid:
        change_status(db, order, S.picking, notify=False)
    db.commit()
    return order


@router.post("/orders/{number}/flag", response_model=OrderOut)
def flag_order(number: int, data: FlagIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    order = get_order(db, store, number)
    order.flagged, order.flag_reason = data.flagged, data.reason if data.flagged else ""
    add_event(order, "flagged" if data.flagged else "unflagged", data.reason)
    db.commit()
    return order


@router.post("/orders/{number}/note", response_model=OrderOut)
def message_customer(number: int, data: TicketReply, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    order = get_order(db, store, number)
    add_event(order, "message", data.message, notify=True)
    db.commit()
    return order


# ---- Customers --------------------------------------------------------------

@router.get("/customers")
def customers(store: Store = Depends(store_member), db: Session = Depends(get_db), q: str | None = None):
    stmt = (select(Customer, func.count(Order.id), func.coalesce(func.sum(Order.total_pence), 0))
            .outerjoin(Order, (Order.customer_id == Customer.id) & Order.status.in_(REVENUE_STATUSES))
            .where(Customer.store_id == store.id).group_by(Customer.id))
    if q:
        stmt = stmt.where(or_(Customer.email.ilike(f"%{q}%"), Customer.name.ilike(f"%{q}%")))
    return [{**CustomerOut.model_validate(c).model_dump(), "orders": n, "spent_pence": spent}
            for c, n, spent in db.execute(stmt.order_by(Customer.created_at.desc()).limit(500))]


# ---- Promotions -------------------------------------------------------------

@router.get("/promotions", response_model=list[PromotionOut])
def list_promotions(store: Store = Depends(store_member), db: Session = Depends(get_db)):
    return db.scalars(select(Promotion).where(Promotion.store_id == store.id).order_by(Promotion.id.desc())).all()


@router.post("/promotions", response_model=PromotionOut, status_code=201)
def create_promotion(data: PromotionIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    promo = Promotion(**data.model_dump(), store_id=store.id)
    db.add(promo)
    commit(db, "That code already exists")
    return promo


@router.put("/promotions/{promo_id}", response_model=PromotionOut)
def update_promotion(promo_id: int, data: PromotionIn, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    promo = get_owned(db, Promotion, promo_id, store)
    for k, v in data.model_dump().items():
        setattr(promo, k, v)
    commit(db, "That code already exists")
    return promo


# ---- Returns ----------------------------------------------------------------

@router.get("/returns", response_model=list[ReturnOut])
def list_returns(store: Store = Depends(store_member), db: Session = Depends(get_db)):
    return db.scalars(select(ReturnRequest).where(ReturnRequest.store_id == store.id)
                      .order_by(ReturnRequest.created_at.desc())).all()


RETURN_FLOW = {
    ReturnStatus.requested: {ReturnStatus.approved, ReturnStatus.rejected},
    ReturnStatus.approved: {ReturnStatus.received, ReturnStatus.rejected},
    ReturnStatus.received: {ReturnStatus.refunded},
}


@router.post("/returns/{return_id}", response_model=ReturnOut)
def update_return(return_id: int, data: ReturnUpdate, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    ret = get_owned(db, ReturnRequest, return_id, store)
    if data.status not in RETURN_FLOW.get(ret.status, set()):
        raise HTTPException(400, f"Can't move a return from {ret.status.value} to {data.status.value}")
    order = ret.order
    lines = {line["order_item_id"]: line["quantity"] for line in ret.items}
    if data.status == ReturnStatus.received and data.restock:
        restock(db, order, lines)
        ret.restocked = True
    if data.status == ReturnStatus.refunded:
        if ret.kind == "refund":
            gross = sum(i.unit_price_pence * lines.get(i.id, 0) for i in order.items)
            # Refund what the customer actually paid: spread any discount across the items.
            amount = gross * (order.subtotal_pence - order.discount_pence) // order.subtotal_pence
            refund(order, amount)
            ret.refund_pence = amount
            if all(lines.get(i.id, 0) >= i.quantity for i in order.items):
                order.status = S.refunded
    ret.status = data.status
    messages = {
        ReturnStatus.approved: "Your return is approved. Please send the items back to us.",
        ReturnStatus.rejected: "We're unable to accept this return. Reply to this email if you have questions.",
        ReturnStatus.received: "We've received your returned items.",
        ReturnStatus.refunded: "Your return is complete." + (
            f" A refund of GH₵{ret.refund_pence / 100:.2f} is on its way." if ret.refund_pence else ""),
    }
    add_event(order, f"return_{data.status.value}", messages[data.status], notify=True)
    db.commit()
    return ret


# ---- Support ----------------------------------------------------------------

@router.get("/tickets", response_model=list[TicketOut])
def list_tickets(store: Store = Depends(store_member), db: Session = Depends(get_db), status: TicketStatus | None = None):
    stmt = select(SupportTicket).where(SupportTicket.store_id == store.id)
    if status:
        stmt = stmt.where(SupportTicket.status == status)
    return db.scalars(stmt.order_by(SupportTicket.created_at.desc())).all()


@router.post("/tickets/{ticket_id}/reply", response_model=TicketOut)
def reply_ticket(ticket_id: int, data: TicketReply, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    t = get_owned(db, SupportTicket, ticket_id, store)
    t.messages = [*t.messages, {"from": "store", "body": data.message, "at": utcnow().isoformat()}]
    t.status = TicketStatus.closed if data.close else TicketStatus.open
    db.commit()
    return t


# ---- Photo uploads ----------------------------------------------------------

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
# Recognise the file by its first bytes, not by the name or type the browser sends.
IMAGE_SIGNATURES = {b"\xff\xd8\xff": "jpg", b"\x89PNG\r\n\x1a\n": "png", b"RIFF": "webp"}


@router.post("/uploads", status_code=201)
async def upload_photo(file: UploadFile = File(...), store: Store = Depends(store_member)):
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(400, "Photos must be 5 MB or smaller")
    ext = next((e for sig, e in IMAGE_SIGNATURES.items() if data.startswith(sig)), None)
    if not ext or (ext == "webp" and data[8:12] != b"WEBP"):
        raise HTTPException(400, "Please upload a JPG, PNG or WebP photo")
    folder = UPLOAD_DIR / str(store.id)
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.{ext}"
    (folder / name).write_bytes(data)
    return {"url": f"/api/uploads/{store.id}/{name}"}


# ---- Bookings ---------------------------------------------------------------

BOOKING_MOVES = {
    BookingStatus.requested: {BookingStatus.confirmed, BookingStatus.declined},
    BookingStatus.confirmed: {BookingStatus.completed, BookingStatus.cancelled},
}


@router.get("/bookings", response_model=list[BookingOut])
def list_bookings(store: Store = Depends(store_member), db: Session = Depends(get_db),
                  view: str = Query("requests", pattern="^(requests|upcoming|past)$")):
    stmt = select(Booking).where(Booking.store_id == store.id)
    if view == "requests":
        stmt = stmt.where(Booking.status == BookingStatus.requested).order_by(Booking.starts_at.asc())
    elif view == "upcoming":
        stmt = stmt.where(Booking.status == BookingStatus.confirmed).order_by(Booking.starts_at.asc())
    else:
        stmt = stmt.where(Booking.status.in_([BookingStatus.completed, BookingStatus.declined, BookingStatus.cancelled])
                          ).order_by(Booking.starts_at.desc()).limit(200)
    return db.scalars(stmt).all()


@router.post("/bookings/{booking_id}", response_model=BookingOut)
def update_booking(booking_id: int, data: BookingUpdate, store: Store = Depends(store_member), db: Session = Depends(get_db)):
    b = get_owned(db, Booking, booking_id, store)
    if data.status not in BOOKING_MOVES.get(b.status, set()):
        raise HTTPException(400, f"A {b.status.value} booking can't be marked {data.status.value}")
    b.status = data.status
    if data.store_note:
        b.store_note = data.store_note
    db.commit()
    return b


# ---- Reports ----------------------------------------------------------------

@router.get("/reports", response_model=Report)
def report(store: Store = Depends(store_member), db: Session = Depends(get_db), days: int = Query(30, ge=1, le=365)):
    since = utcnow() - timedelta(days=days)
    in_range = (Order.store_id == store.id, Order.created_at >= since)
    paid = (*in_range, Order.status.in_(REVENUE_STATUSES))
    revenue = db.scalar(select(func.coalesce(func.sum(Order.total_pence), 0)).where(*paid)) or 0
    orders = db.scalar(select(func.count()).where(*paid)) or 0
    abandoned_cutoff = utcnow() - timedelta(hours=1)
    abandoned = db.execute(select(func.count(), func.coalesce(func.sum(Order.total_pence), 0)).where(
        *in_range, Order.status == S.pending_payment, Order.created_at < abandoned_cutoff)).one()
    stale = utcnow() - timedelta(hours=48)
    unresolved = db.scalar(select(func.count()).where(
        Order.store_id == store.id,
        or_(Order.flagged, Order.status.in_(TO_FULFIL) & (Order.created_at < stale)))) or 0
    refunds = db.scalar(select(func.coalesce(func.sum(ReturnRequest.refund_pence), 0)).where(
        ReturnRequest.store_id == store.id, ReturnRequest.created_at >= since)) or 0
    best = db.execute(
        select(OrderItem.product_id, OrderItem.title, func.sum(OrderItem.quantity),
               func.sum(OrderItem.quantity * OrderItem.unit_price_pence))
        .join(Order).where(*paid).group_by(OrderItem.product_id, OrderItem.title)
        .order_by(func.sum(OrderItem.quantity).desc()).limit(10)).all()
    by_day: dict[str, DayTotal] = {}
    for created, total in db.execute(select(Order.created_at, Order.total_pence).where(*paid)):
        key = created.date().isoformat()
        d = by_day.setdefault(key, DayTotal(day=key, revenue_pence=0, orders=0))
        d.revenue_pence += total
        d.orders += 1
    return Report(
        days=days, revenue_pence=revenue, orders=orders,
        average_order_pence=revenue // orders if orders else 0, refunds_pence=refunds,
        abandoned_checkouts=abandoned[0], abandoned_value_pence=abandoned[1], unresolved_orders=unresolved,
        best_sellers=[BestSeller(product_id=p, title=t, units=u, revenue_pence=r) for p, t, u, r in best],
        daily=sorted(by_day.values(), key=lambda d: d.day),
    )

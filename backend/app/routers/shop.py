"""Public storefront API: /api/shop/{slug}/... No login. Customers check out as guests."""
from datetime import datetime, timedelta, timezone
from typing import Literal

import stripe
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session, selectinload

from ..auth import create_customer_token, hash_password, optional_customer, shopper_oauth2, verify_password
from ..config import settings
from ..db import get_db
from ..models import (
    Booking, Category, Customer, Order, OrderItem, OrderStatus, Product, ProductStatus, ReturnRequest,
    ShippingRate, Store, SupportTicket, Variant,
)
from ..schemas import (
    BookingCreate, CheckoutIn, CheckoutOut, LoginIn, ProductCard, ProductOut, ProductPage, PublicOrder, QuoteIn, QuoteOut,
    ReturnCreate, SavedAddress, ShopperOrder, ShopperOut, ShopperRegister, ShopperUpdate, StorefrontOut,
    TicketCreate, Token,
)
from ..services import add_event, mark_paid, quote

router = APIRouter(prefix="/api/shop/{slug}", tags=["storefront"])
webhooks = APIRouter(tags=["webhooks"])
directory = APIRouter(tags=["storefront"])


@directory.get("/api/directory")
def list_shops(db: Session = Depends(get_db)):
    """Every shop with at least one live product, for the marketplace landing page."""
    counts = (select(Product.store_id, func.count().label("n")).where(Product.status == ProductStatus.active)
              .group_by(Product.store_id).subquery())
    rows = db.execute(select(Store, counts.c.n).join(counts, counts.c.store_id == Store.id)
                      .order_by(counts.c.n.desc()).limit(48)).all()
    return [{"slug": s.slug, "name": s.name, "tagline": s.tagline, "template": s.template.value, "products": n}
            for s, n in rows]


def get_store(slug: str, db: Session = Depends(get_db)) -> Store:
    store = db.scalar(select(Store).where(Store.slug == slug))
    if not store:
        raise HTTPException(404, "Shop not found")
    return store


def descendants(db: Session, store: Store, cat_id: int) -> list[int]:
    cats = db.execute(select(Category.id, Category.parent_id).where(Category.store_id == store.id)).all()
    ids, frontier = {cat_id}, [cat_id]
    while frontier:
        frontier = [c for c, p in cats if p in frontier and c not in ids]
        ids.update(frontier)
    return list(ids)


@router.get("", response_model=StorefrontOut)
def storefront(store: Store = Depends(get_store), db: Session = Depends(get_db)):
    # Only show categories that actually have something in them (or a child that does).
    cats = db.scalars(select(Category).where(Category.store_id == store.id)
                      .order_by(Category.position, Category.name)).all()
    stocked = set(db.scalars(select(Product.category_id).where(
        Product.store_id == store.id, Product.status == ProductStatus.active)).all())
    parents = {c.id: c.parent_id for c in cats}
    visible = set()
    for cid in stocked:
        while cid is not None and cid not in visible:
            visible.add(cid)
            cid = parents.get(cid)
    rates = db.scalars(select(ShippingRate).where(ShippingRate.store_id == store.id)
                       .order_by(ShippingRate.price_pence)).all()
    return StorefrontOut(store=store, categories=[c for c in cats if c.id in visible], shipping_rates=rates)


@router.get("/products", response_model=ProductPage)
def products(
    store: Store = Depends(get_store), db: Session = Depends(get_db),
    q: str | None = None,
    category: str | None = None,
    collection: Literal["new", "best", "sale"] | None = None,
    min_price: int | None = Query(None, ge=0),
    max_price: int | None = Query(None, ge=0),
    in_stock: bool = False,
    option: list[str] = Query(default=[], description="Filter by variant option, e.g. Size:M"),
    sort: Literal["featured", "newest", "price_asc", "price_desc"] = "featured",
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=60),
):
    price = func.min(Variant.price_pence)
    stmt = (select(Product, price, func.max(Variant.compare_at_pence), func.sum(Variant.stock))
            .join(Variant).where(Product.store_id == store.id, Product.status == ProductStatus.active)
            .group_by(Product.id))
    if q:
        stmt = stmt.where(or_(Product.title.ilike(f"%{q}%"), Product.description.ilike(f"%{q}%")))
    if category:
        cat = db.scalar(select(Category).where(Category.store_id == store.id, Category.slug == category))
        if not cat:
            raise HTTPException(404, "Category not found")
        stmt = stmt.where(Product.category_id.in_(descendants(db, store, cat.id)))
    if collection == "new":
        stmt = stmt.where(Product.created_at >= datetime.now(timezone.utc) - timedelta(days=30))
    if collection == "sale":
        stmt = stmt.where(Variant.compare_at_pence > Variant.price_pence)
    # Option filters (Size:M) run in Python below, because JSON lookups differ between databases.
    if min_price is not None:
        stmt = stmt.having(price >= min_price)
    if max_price is not None:
        stmt = stmt.having(price <= max_price)
    if in_stock:
        stmt = stmt.having(func.sum(Variant.stock) > 0)
    if collection == "best" or sort == "featured":
        sold = (select(func.coalesce(func.sum(OrderItem.quantity), 0)).where(OrderItem.product_id == Product.id)
                .scalar_subquery())
        stmt = stmt.order_by(sold.desc(), Product.created_at.desc())
    elif sort == "newest":
        stmt = stmt.order_by(Product.created_at.desc())
    elif sort == "price_asc":
        stmt = stmt.order_by(price.asc())
    else:
        stmt = stmt.order_by(price.desc())

    rows = db.execute(stmt.options(selectinload(Product.variants))).all()
    if option:
        wanted = [o.partition(":")[::2] for o in option]
        rows = [r for r in rows if any(all(v.options.get(n) == val for n, val in wanted) for v in r[0].variants)]
    total = len(rows)
    rows = rows[(page - 1) * page_size: page * page_size]
    items = [ProductCard(id=p.id, title=p.title, slug=p.slug, image=p.images[0] if p.images else None,
                         price_from_pence=pmin, compare_at_pence=cmp if cmp and cmp > pmin else None,
                         in_stock=(stock or 0) > 0, category_id=p.category_id)
             for p, pmin, cmp, stock in rows]
    return ProductPage(items=items, total=total)


@router.get("/facets")
def facets(category: str | None = None, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    """Option filters for a listing, e.g. {"Size": ["S", "M"], "Colour": ["Navy"]}."""
    stmt = select(Product.option_names, Variant.options).join(Variant).where(
        Product.store_id == store.id, Product.status == ProductStatus.active)
    if category:
        cat = db.scalar(select(Category).where(Category.store_id == store.id, Category.slug == category))
        if cat:
            stmt = stmt.where(Product.category_id.in_(descendants(db, store, cat.id)))
    out: dict[str, list[str]] = {}
    for names, options in db.execute(stmt):
        for name in names:
            value = options.get(name)
            if value and value not in out.setdefault(name, []):
                out[name].append(value)
    return {k: v for k, v in out.items() if len(v) > 1}


@router.get("/products/{product_slug}", response_model=ProductOut)
def product(product_slug: str, preview: bool = False, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    p = db.scalar(select(Product).where(Product.store_id == store.id, Product.slug == product_slug))
    # Drafts are visible with ?preview=1 so staff can check a listing before publishing it.
    if not p or p.status == ProductStatus.archived or (p.status == ProductStatus.draft and not preview):
        raise HTTPException(404, "Product not found")
    return p


@router.post("/quote", response_model=QuoteOut)
def get_quote(data: QuoteIn, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    return quote(db, store, data)[0]


@router.post("/checkout", response_model=CheckoutOut)
def checkout(data: CheckoutIn, store: Store = Depends(get_store), db: Session = Depends(get_db),
             token: str | None = Depends(shopper_oauth2)):
    shopper = optional_customer(token, store, db)
    q, rate, promo = quote(db, store, data)
    if q.problems:
        raise HTTPException(400, " ".join(q.problems))
    if not rate.is_pickup and not data.address:
        raise HTTPException(400, "Please enter a delivery address")

    email = shopper.email if shopper else data.email.lower()
    customer = shopper or db.scalar(select(Customer).where(Customer.store_id == store.id, Customer.email == email))
    if not customer:
        customer = Customer(store_id=store.id, email=email, name=data.name, phone=data.phone)
        db.add(customer)
    else:
        customer.name, customer.phone = data.name, data.phone or customer.phone
    if shopper and data.save_address and data.address and not rate.is_pickup:
        saved = [SavedAddress.model_validate(a) for a in shopper.addresses]
        new = SavedAddress(**data.address.model_dump(), label="Home" if not saved else f"Address {len(saved) + 1}")
        if not any(a.line1 == new.line1 and a.postcode == new.postcode for a in saved) and len(saved) < 10:
            shopper.addresses = [*shopper.addresses, new.model_dump()]

    number = store.next_order_number
    store.next_order_number += 1
    order = Order(
        store_id=store.id, number=number, customer=customer,
        address=data.address.model_dump() if data.address and not rate.is_pickup else {},
        shipping_name=rate.name, shipping_pence=q.shipping_pence, is_pickup=rate.is_pickup,
        subtotal_pence=q.subtotal_pence, discount_pence=q.discount_pence,
        promo_code=promo.code if promo else "", total_pence=q.total_pence,
    )
    for line in q.lines:
        v = db.get(Variant, line.variant_id)
        order.items.append(OrderItem(variant_id=v.id, product_id=v.product_id, title=line.title, options=v.options,
                                     sku=v.sku, quantity=line.quantity, unit_price_pence=line.unit_price_pence))
    db.add(order)
    add_event(order, "placed", "Order placed")
    if promo:
        promo.uses += 1
    db.flush()

    if not settings.stripe_secret_key:
        # Dev mode: no Stripe key, so treat the order as paid immediately.
        mark_paid(db, order)
        db.commit()
        return CheckoutOut(order_number=number, checkout_url=None)

    lines = [{"quantity": l.quantity, "price_data": {"currency": "gbp", "unit_amount": l.unit_price_pence,
              "product_data": {"name": l.title + (" – " + ", ".join(l.options.values()) if l.options else "")}}}
             for l in q.lines]
    params = dict(
        mode="payment", line_items=lines, customer_email=email,
        client_reference_id=str(order.id), metadata={"order_id": str(order.id)},
        success_url=f"{settings.frontend_url}/s/{store.slug}/order/{number}?email={email}",
        cancel_url=f"{settings.frontend_url}/s/{store.slug}/checkout",
    )
    if q.shipping_pence:
        params["shipping_options"] = [{"shipping_rate_data": {
            "type": "fixed_amount", "display_name": rate.name,
            "fixed_amount": {"amount": q.shipping_pence, "currency": "gbp"}}}]
    if q.discount_pence:
        coupon = stripe.Coupon.create(amount_off=q.discount_pence, currency="gbp", duration="once",
                                      name=promo.code)
        params["discounts"] = [{"coupon": coupon.id}]
    if store.stripe_account_id:
        params["payment_intent_data"] = {
            "transfer_data": {"destination": store.stripe_account_id},
            "application_fee_amount": q.total_pence * settings.platform_fee_bps // 10_000,
        }
    session = stripe.checkout.Session.create(**params)
    order.stripe_session_id = session.id
    db.commit()
    return CheckoutOut(order_number=number, checkout_url=session.url)


def find_order(db: Session, store: Store, number: int, email: str) -> Order:
    order = db.scalar(select(Order).join(Customer).where(
        Order.store_id == store.id, Order.number == number, Customer.email == email.lower()))
    if not order:
        raise HTTPException(404, "We couldn't find an order with that number and email")
    return order


@router.get("/orders/{number}", response_model=PublicOrder)
def track_order(number: int, email: str, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    o = find_order(db, store, number, email)
    return PublicOrder(
        number=o.number, status=o.status, created_at=o.created_at, shipping_name=o.shipping_name,
        is_pickup=o.is_pickup, tracking_number=o.tracking_number, subtotal_pence=o.subtotal_pence,
        discount_pence=o.discount_pence, shipping_pence=o.shipping_pence, total_pence=o.total_pence,
        items=o.items, updates=[e for e in o.events if e.notify_customer],
    )


@router.post("/returns", status_code=201)
def request_return(data: ReturnCreate, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    order = find_order(db, store, data.order_number, data.email)
    if order.status != OrderStatus.delivered:
        raise HTTPException(400, "Returns can be started once your order has been delivered")
    delivered_at = max((e.created_at for e in order.events if e.status == "delivered"), default=order.created_at)
    if delivered_at.tzinfo is None:
        delivered_at = delivered_at.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) - delivered_at > timedelta(days=store.returns_window_days):
        raise HTTPException(400, f"Returns must be started within {store.returns_window_days} days of delivery")
    qty = {i.id: i.quantity for i in order.items}
    for line in data.items:
        if line.order_item_id not in qty or line.quantity > qty[line.order_item_id]:
            raise HTTPException(400, "That item isn't on this order")
    if db.scalar(select(exists().where(ReturnRequest.order_id == order.id, ReturnRequest.status != "rejected"))):
        raise HTTPException(400, "A return is already open for this order. We'll be in touch soon.")
    db.add(ReturnRequest(store_id=store.id, order_id=order.id, items=[l.model_dump() for l in data.items],
                         reason=data.reason, kind=data.kind))
    add_event(order, "return_requested", "We've received your return request and will reply shortly.", notify=True)
    db.commit()
    return {"ok": True}


@router.post("/contact", status_code=201)
def contact(data: TicketCreate, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    db.add(SupportTicket(
        store_id=store.id, email=data.email.lower(), name=data.name, order_number=data.order_number,
        subject=data.subject,
        messages=[{"from": "customer", "body": data.message, "at": datetime.now(timezone.utc).isoformat()}],
    ))
    db.commit()
    return {"ok": True}


@router.post("/bookings", status_code=201)
def request_booking(data: BookingCreate, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    if not store.bookings_enabled:
        raise HTTPException(400, "This shop isn't taking bookings")
    starts_at = data.starts_at if data.starts_at.tzinfo else data.starts_at.replace(tzinfo=timezone.utc)
    if starts_at < datetime.now(timezone.utc):
        raise HTTPException(400, "Please choose a time in the future")
    title = ""
    if data.product_id is not None:
        product = db.get(Product, data.product_id)
        if not product or product.store_id != store.id or product.status != ProductStatus.active:
            raise HTTPException(404, "Product not found")
        title = product.title
    db.add(Booking(store_id=store.id, product_id=data.product_id, product_title=title, name=data.name,
                   email=data.email.lower(), phone=data.phone, starts_at=starts_at, notes=data.notes))
    db.commit()
    return {"ok": True}


# ---- Shopper accounts -------------------------------------------------------

def require_shopper(store: Store = Depends(get_store), db: Session = Depends(get_db),
                    token: str | None = Depends(shopper_oauth2)) -> Customer:
    shopper = optional_customer(token, store, db)
    if not shopper:
        raise HTTPException(401, "Please sign in")
    return shopper


@router.post("/account/register", response_model=Token)
def shopper_register(data: ShopperRegister, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    email = data.email.lower()
    customer = db.scalar(select(Customer).where(Customer.store_id == store.id, Customer.email == email))
    if customer and customer.password_hash:
        raise HTTPException(400, "You already have an account. Please sign in.")
    if not customer:  # a past guest keeps the same customer record
        customer = Customer(store_id=store.id, email=email, name=data.name)
        db.add(customer)
    customer.name = data.name
    customer.password_hash = hash_password(data.password)
    customer.account_created_at = datetime.now(timezone.utc)
    db.commit()
    return Token(access_token=create_customer_token(customer))


@router.post("/account/login", response_model=Token)
def shopper_login(data: LoginIn, store: Store = Depends(get_store), db: Session = Depends(get_db)):
    customer = db.scalar(select(Customer).where(Customer.store_id == store.id, Customer.email == data.email.lower()))
    if not customer or not customer.password_hash or not verify_password(data.password, customer.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    return Token(access_token=create_customer_token(customer))


@router.get("/account", response_model=ShopperOut)
def shopper_me(shopper: Customer = Depends(require_shopper)):
    return shopper


@router.put("/account", response_model=ShopperOut)
def shopper_update(data: ShopperUpdate, shopper: Customer = Depends(require_shopper), db: Session = Depends(get_db)):
    shopper.name, shopper.phone = data.name, data.phone
    shopper.addresses = [a.model_dump() for a in data.addresses]
    db.commit()
    return shopper


@router.get("/account/orders", response_model=list[ShopperOrder])
def shopper_orders(shopper: Customer = Depends(require_shopper), db: Session = Depends(get_db)):
    orders = db.scalars(select(Order).where(
        Order.customer_id == shopper.id, Order.created_at >= shopper.account_created_at,
    ).order_by(Order.created_at.desc())).all()
    return [ShopperOrder(number=o.number, status=o.status, created_at=o.created_at, total_pence=o.total_pence,
                         item_count=sum(i.quantity for i in o.items),
                         first_item=o.items[0].title if o.items else "") for o in orders]


@webhooks.post("/api/stripe/webhook", include_in_schema=False)
async def stripe_webhook(request: Request, db: Session = Depends(get_db)):
    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(
            payload, request.headers.get("stripe-signature", ""), settings.stripe_webhook_secret)
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(400, "Invalid webhook")
    obj = event["data"]["object"]
    order = db.scalar(select(Order).where(Order.stripe_session_id == obj.get("id")))
    if order and event["type"] == "checkout.session.completed" and obj.get("payment_status") == "paid":
        mark_paid(db, order, obj.get("payment_intent"))
    elif order and event["type"] == "checkout.session.expired" and order.status == OrderStatus.pending_payment:
        order.flagged, order.flag_reason = False, ""
        add_event(order, "checkout_expired", "Customer didn't complete payment")
    db.commit()
    return {"ok": True}

"""Business rules shared by the storefront and admin APIs."""
import logging

import stripe
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .models import (
    Category, Order, OrderEvent, OrderStatus, Product, ProductStatus, Promotion,
    ShippingRate, Store, StoreTemplate, Variant,
)
from .schemas import QuoteIn, QuoteLine, QuoteOut

log = logging.getLogger("ukservices")
stripe.api_key = settings.stripe_secret_key

S = OrderStatus
TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    S.pending_payment: {S.paid, S.cancelled},
    S.paid: {S.picking, S.cancelled},
    S.picking: {S.packed, S.cancelled},
    S.packed: {S.shipped, S.ready_for_pickup},
    S.shipped: {S.delivered},
    S.ready_for_pickup: {S.delivered},
    S.delivered: set(),
    S.cancelled: set(),
    S.refunded: set(),
}

CUSTOMER_MESSAGES = {
    S.paid: "Thanks! We've received your payment and your order is confirmed.",
    S.picking: "We're preparing your order.",
    S.packed: "Your order is packed.",
    S.shipped: "Your order is on its way.",
    S.ready_for_pickup: "Your order is ready to collect.",
    S.delivered: "Your order has been delivered.",
    S.cancelled: "Your order has been cancelled. Any payment taken will be refunded.",
    S.refunded: "Your refund has been issued.",
}

TEMPLATE_CATEGORIES: dict[StoreTemplate, list[tuple[str, list[str]]]] = {
    StoreTemplate.retail: [
        ("New arrivals", []),
        ("Clothing & accessories", ["Men", "Women", "Kids"]),
        ("Home & living", []),
        ("Electronics", []),
        ("Gift cards", []),
    ],
    StoreTemplate.cars: [
        ("Used cars", ["Saloon", "SUV", "Pickup", "Hatchback"]),
        ("Vans", []),
        ("Parts & accessories", []),
    ],
    StoreTemplate.services: [
        ("Services", []),
        ("Packages", []),
        ("Gift vouchers", []),
    ],
}


def slugify(text: str) -> str:
    out, dash = [], False
    for ch in text.lower():
        if ch.isalnum():
            out.append(ch)
            dash = False
        elif not dash:
            out.append("-")
            dash = True
    return "".join(out).strip("-")[:60] or "item"


def seed_store(db: Session, store: Store) -> None:
    """Give a new store sensible starting categories and delivery options."""
    for pos, (name, children) in enumerate(TEMPLATE_CATEGORIES[store.template]):
        parent = Category(store_id=store.id, name=name, slug=slugify(name), position=pos)
        db.add(parent)
        db.flush()
        for cpos, child in enumerate(children):
            db.add(Category(store_id=store.id, parent_id=parent.id, name=child,
                            slug=f"{parent.slug}-{slugify(child)}", position=cpos))
    if store.template == StoreTemplate.services:
        db.add(ShippingRate(store_id=store.id, name="Booked appointment / digital", price_pence=0,
                            min_days=0, max_days=0, is_pickup=True))
    elif store.template == StoreTemplate.cars:
        db.add(ShippingRate(store_id=store.id, name="Collect from forecourt", price_pence=0,
                            min_days=1, max_days=3, is_pickup=True))
        db.add(ShippingRate(store_id=store.id, name="Nationwide delivery", price_pence=150000,
                            min_days=3, max_days=7))
    else:
        db.add(ShippingRate(store_id=store.id, name="Rider delivery in town", price_pence=3000,
                            free_over_pence=100000, min_days=1, max_days=2))
        db.add(ShippingRate(store_id=store.id, name="Nationwide courier", price_pence=6000,
                            min_days=2, max_days=5))
        db.add(ShippingRate(store_id=store.id, name="Pick up from the shop", price_pence=0,
                            min_days=1, max_days=2, is_pickup=True))
    store.delivery_info = store.delivery_info or "Delivery times are shown at checkout."
    store.returns_policy = store.returns_policy or (
        "Return unused items within 30 days for a full refund. Start a return from the Help page."
    )


def quote(db: Session, store: Store, data: QuoteIn) -> tuple[QuoteOut, ShippingRate | None, Promotion | None]:
    lines, problems, subtotal = [], [], 0
    for line in data.items:
        row = db.execute(
            select(Variant, Product).join(Product).where(Variant.id == line.variant_id, Product.store_id == store.id)
        ).first()
        if not row or row.Product.status != ProductStatus.active:
            problems.append(f"An item in your basket is no longer available (#{line.variant_id}).")
            continue
        v, p = row
        if v.stock < line.quantity:
            problems.append(f"Only {v.stock} left of '{p.title}'.")
        lines.append(QuoteLine(
            variant_id=v.id, product_slug=p.slug, title=p.title, options=v.options,
            image=p.images[0] if p.images else None, quantity=line.quantity,
            unit_price_pence=v.price_pence, available=v.stock,
        ))
        subtotal += v.price_pence * line.quantity

    promo, promo_valid, discount = None, None, 0
    if data.promo_code:
        promo = db.scalar(select(Promotion).where(
            Promotion.store_id == store.id, Promotion.code == data.promo_code.strip().upper(), Promotion.active))
        promo_valid = bool(promo and subtotal >= promo.min_subtotal_pence)
        if promo_valid:
            discount = min(subtotal, subtotal * promo.percent_off // 100 + promo.amount_off_pence)
        else:
            promo = None

    rate, shipping = None, 0
    if data.shipping_rate_id is not None:
        rate = db.scalar(select(ShippingRate).where(
            ShippingRate.id == data.shipping_rate_id, ShippingRate.store_id == store.id))
        if not rate:
            problems.append("Please choose a delivery option.")
        else:
            free = rate.free_over_pence is not None and subtotal - discount >= rate.free_over_pence
            shipping = 0 if free else rate.price_pence

    total = subtotal - discount + shipping
    return QuoteOut(lines=lines, subtotal_pence=subtotal, discount_pence=discount, shipping_pence=shipping,
                    total_pence=total, promo_valid=promo_valid, problems=problems), rate, promo


def add_event(order: Order, status: str, note: str = "", notify: bool = False) -> None:
    order.events.append(OrderEvent(status=status, note=note, notify_customer=notify))
    if notify:
        # Hook up an email/SMS provider here (e.g. Postmark, Twilio). For now we log it.
        log.info("Notify %s about order #%s: %s %s", order.customer.email, order.number, status, note)


def mark_paid(db: Session, order: Order, payment_intent: str | None = None) -> None:
    """Payment confirmed: take stock, flag anything that needs a human."""
    if order.status != S.pending_payment:
        return
    order.status = S.paid
    order.stripe_payment_intent = payment_intent
    short = []
    for item in order.items:
        v = db.get(Variant, item.variant_id)
        if v.stock < item.quantity:
            short.append(item.title)
        v.stock = max(0, v.stock - item.quantity)
    if short:
        order.flagged = True
        order.flag_reason = "Oversold: " + ", ".join(short)
    add_event(order, S.paid.value, CUSTOMER_MESSAGES[S.paid], notify=True)


def restock(db: Session, order: Order, lines: dict[int, int] | None = None) -> None:
    """Put items back on the shelf. lines maps order_item_id -> quantity (default: everything)."""
    for item in order.items:
        qty = item.quantity if lines is None else lines.get(item.id, 0)
        if qty:
            db.get(Variant, item.variant_id).stock += qty


def refund(order: Order, amount_pence: int) -> None:
    if amount_pence <= 0 or not order.stripe_payment_intent or not settings.stripe_secret_key:
        return
    try:
        stripe.Refund.create(payment_intent=order.stripe_payment_intent, amount=amount_pence)
    except stripe.StripeError as e:
        raise HTTPException(502, f"Stripe refund failed: {e.user_message or e}")


def change_status(db: Session, order: Order, new: OrderStatus, note: str = "", notify: bool = True) -> None:
    if new not in TRANSITIONS[order.status]:
        raise HTTPException(400, f"Can't move an order from {order.status.value} to {new.value}")
    was_paid = order.status != S.pending_payment
    if new == S.paid:
        mark_paid(db, order)
        return
    if new == S.cancelled and was_paid:
        refund(order, order.total_pence)
        restock(db, order)
    order.status = new
    if new == S.cancelled:
        order.flagged = False
    message = note or CUSTOMER_MESSAGES.get(new, "")
    add_event(order, new.value, message, notify=notify)

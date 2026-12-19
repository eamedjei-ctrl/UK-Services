"""Multi-tenant data model. Everything a business owns hangs off a Store."""
import enum
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now():
    return datetime.now(timezone.utc)


class StoreTemplate(str, enum.Enum):
    retail = "retail"
    cars = "cars"
    services = "services"


class Role(str, enum.Enum):
    owner = "owner"
    staff = "staff"


class ProductStatus(str, enum.Enum):
    draft = "draft"  # previewable by staff, hidden from customers
    active = "active"
    archived = "archived"


class OrderStatus(str, enum.Enum):
    pending_payment = "pending_payment"
    paid = "paid"
    picking = "picking"
    packed = "packed"
    shipped = "shipped"
    ready_for_pickup = "ready_for_pickup"
    delivered = "delivered"
    cancelled = "cancelled"
    refunded = "refunded"


class ReturnStatus(str, enum.Enum):
    requested = "requested"
    approved = "approved"
    received = "received"
    refunded = "refunded"
    rejected = "rejected"


class TicketStatus(str, enum.Enum):
    open = "open"
    closed = "closed"


class BookingStatus(str, enum.Enum):
    requested = "requested"  # waiting for the store to reply
    confirmed = "confirmed"
    declined = "declined"
    cancelled = "cancelled"
    completed = "completed"


# ---- Platform ---------------------------------------------------------------

class User(Base):
    """A platform account: someone who runs or works in one or more stores."""
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_superadmin: Mapped[bool] = mapped_column(Boolean, default=False)  # runs the whole platform
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Store(Base):
    __tablename__ = "stores"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    template: Mapped[StoreTemplate] = mapped_column(Enum(StoreTemplate), default=StoreTemplate.retail)
    tagline: Mapped[str] = mapped_column(String(200), default="")
    contact_email: Mapped[str] = mapped_column(String(255), default="")
    delivery_info: Mapped[str] = mapped_column(Text, default="")
    returns_policy: Mapped[str] = mapped_column(Text, default="")
    returns_window_days: Mapped[int] = mapped_column(Integer, default=30)
    stripe_account_id: Mapped[str | None] = mapped_column(String(255))  # Stripe Connect account
    next_order_number: Mapped[int] = mapped_column(Integer, default=1001)
    whatsapp: Mapped[str] = mapped_column(String(20), default="")  # e.g. 0241234567 or 233241234567
    bookings_enabled: Mapped[bool] = mapped_column(Boolean, default=False)  # customers can request appointments
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class StoreMember(Base):
    __tablename__ = "store_members"
    __table_args__ = (UniqueConstraint("store_id", "user_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    role: Mapped[Role] = mapped_column(Enum(Role), default=Role.staff)
    store: Mapped[Store] = relationship()


# ---- Catalogue --------------------------------------------------------------

class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("store_id", "slug"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"))
    name: Mapped[str] = mapped_column(String(80))
    slug: Mapped[str] = mapped_column(String(80))
    position: Mapped[int] = mapped_column(Integer, default=0)
    in_menu: Mapped[bool] = mapped_column(Boolean, default=True)


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("store_id", "slug"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    images: Mapped[list] = mapped_column(JSON, default=list)
    # Option names, e.g. ["Size", "Colour"]; each variant carries values for them.
    option_names: Mapped[list] = mapped_column(JSON, default=list)
    # Free-form specs: cars -> make/model/year/mileage/fuel; services -> duration/area
    attributes: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[ProductStatus] = mapped_column(Enum(ProductStatus), default=ProductStatus.draft)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    variants: Mapped[list["Variant"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="Variant.id"
    )


class Variant(Base):
    __tablename__ = "variants"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    options: Mapped[dict] = mapped_column(JSON, default=dict)  # {"Size": "M", "Colour": "Navy"}
    sku: Mapped[str] = mapped_column(String(80), default="")
    price_pence: Mapped[int] = mapped_column(Integer)
    compare_at_pence: Mapped[int | None] = mapped_column(Integer)  # shows as "was GH₵x" -> Sale
    stock: Mapped[int] = mapped_column(Integer, default=0)
    low_stock_threshold: Mapped[int] = mapped_column(Integer, default=3)
    product: Mapped[Product] = relationship(back_populates="variants")


class ShippingRate(Base):
    __tablename__ = "shipping_rates"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    price_pence: Mapped[int] = mapped_column(Integer, default=0)
    free_over_pence: Mapped[int | None] = mapped_column(Integer)
    min_days: Mapped[int] = mapped_column(Integer, default=2)
    max_days: Mapped[int] = mapped_column(Integer, default=4)
    is_pickup: Mapped[bool] = mapped_column(Boolean, default=False)


class Promotion(Base):
    __tablename__ = "promotions"
    __table_args__ = (UniqueConstraint("store_id", "code"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    code: Mapped[str] = mapped_column(String(40))
    percent_off: Mapped[int] = mapped_column(Integer, default=0)
    amount_off_pence: Mapped[int] = mapped_column(Integer, default=0)
    min_subtotal_pence: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    uses: Mapped[int] = mapped_column(Integer, default=0)


# ---- Customers & orders -----------------------------------------------------

class Customer(Base):
    """A shopper at one store. Guest checkout creates or reuses one by email."""
    __tablename__ = "customers"
    __table_args__ = (UniqueConstraint("store_id", "email"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    email: Mapped[str] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(40), default="")
    # Set when the shopper creates an account; guests have no password.
    password_hash: Mapped[str | None] = mapped_column(String(255))
    addresses: Mapped[list] = mapped_column(JSON, default=list)  # saved delivery addresses
    # Emails aren't verified yet, so an account only shows orders placed after it was created.
    account_created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (UniqueConstraint("store_id", "number"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    number: Mapped[int] = mapped_column(Integer)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"), index=True)
    status: Mapped[OrderStatus] = mapped_column(Enum(OrderStatus), default=OrderStatus.pending_payment, index=True)
    flagged: Mapped[bool] = mapped_column(Boolean, default=False)
    flag_reason: Mapped[str] = mapped_column(String(255), default="")
    address: Mapped[dict] = mapped_column(JSON, default=dict)
    shipping_name: Mapped[str] = mapped_column(String(80))
    shipping_pence: Mapped[int] = mapped_column(Integer, default=0)
    is_pickup: Mapped[bool] = mapped_column(Boolean, default=False)
    subtotal_pence: Mapped[int] = mapped_column(Integer)
    discount_pence: Mapped[int] = mapped_column(Integer, default=0)
    promo_code: Mapped[str] = mapped_column(String(40), default="")
    total_pence: Mapped[int] = mapped_column(Integer)
    tracking_number: Mapped[str] = mapped_column(String(120), default="")
    stripe_session_id: Mapped[str | None] = mapped_column(String(255), index=True)
    stripe_payment_intent: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    customer: Mapped[Customer] = relationship()
    items: Mapped[list["OrderItem"]] = relationship(cascade="all, delete-orphan")
    events: Mapped[list["OrderEvent"]] = relationship(cascade="all, delete-orphan", order_by="OrderEvent.id")


class OrderItem(Base):
    __tablename__ = "order_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("variants.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    title: Mapped[str] = mapped_column(String(200))  # snapshot at time of order
    options: Mapped[dict] = mapped_column(JSON, default=dict)
    sku: Mapped[str] = mapped_column(String(80), default="")
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price_pence: Mapped[int] = mapped_column(Integer)
    picked: Mapped[bool] = mapped_column(Boolean, default=False)


class OrderEvent(Base):
    """Order timeline. Events with notify_customer=True are what the customer is sent."""
    __tablename__ = "order_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    status: Mapped[str] = mapped_column(String(40))
    note: Mapped[str] = mapped_column(Text, default="")
    notify_customer: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ReturnRequest(Base):
    __tablename__ = "returns"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    items: Mapped[list] = mapped_column(JSON, default=list)  # [{"order_item_id": 1, "quantity": 1}]
    reason: Mapped[str] = mapped_column(Text, default="")
    kind: Mapped[str] = mapped_column(String(20), default="refund")  # refund | exchange
    status: Mapped[ReturnStatus] = mapped_column(Enum(ReturnStatus), default=ReturnStatus.requested, index=True)
    refund_pence: Mapped[int] = mapped_column(Integer, default=0)
    restocked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    order: Mapped[Order] = relationship()

    @property
    def order_number(self) -> int:
        return self.order.number


class SupportTicket(Base):
    __tablename__ = "tickets"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    email: Mapped[str] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(String(120), default="")
    order_number: Mapped[int | None] = mapped_column(Integer)
    subject: Mapped[str] = mapped_column(String(200))
    status: Mapped[TicketStatus] = mapped_column(Enum(TicketStatus), default=TicketStatus.open, index=True)
    messages: Mapped[list] = mapped_column(JSON, default=list)  # [{"from": "customer"|"store", "body", "at"}]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Booking(Base):
    """An appointment a customer asks for from a product page; the store confirms or declines it."""
    __tablename__ = "bookings"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"))
    product_title: Mapped[str] = mapped_column(String(200), default="")
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255))
    phone: Mapped[str] = mapped_column(String(40), default="")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[BookingStatus] = mapped_column(Enum(BookingStatus), default=BookingStatus.requested, index=True)
    store_note: Mapped[str] = mapped_column(Text, default="")  # message back to the customer
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

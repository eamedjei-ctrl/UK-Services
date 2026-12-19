from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from .models import BookingStatus, OrderStatus, ProductStatus, ReturnStatus, Role, StoreTemplate, TicketStatus

SLUG = r"^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$"


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- Auth -------------------------------------------------------------------

class UserCreate(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORM):
    id: int
    email: EmailStr
    name: str
    is_superadmin: bool


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ---- Stores -----------------------------------------------------------------

class StoreCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    slug: str = Field(pattern=SLUG)
    template: StoreTemplate = StoreTemplate.retail


class StoreSettings(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    tagline: str = ""
    contact_email: str = ""
    delivery_info: str = ""
    returns_policy: str = ""
    returns_window_days: int = Field(default=30, ge=0, le=365)
    bookings_enabled: bool = False
    whatsapp: str = Field(default="", max_length=20, pattern=r"^[0-9+ ]*$")


class StoreOut(ORM):
    id: int
    slug: str
    name: str
    template: StoreTemplate
    tagline: str
    contact_email: str
    delivery_info: str
    returns_policy: str
    returns_window_days: int
    bookings_enabled: bool
    whatsapp: str


class MyStore(BaseModel):
    store: StoreOut
    role: Role


# ---- Catalogue --------------------------------------------------------------

class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    slug: str = Field(pattern=SLUG)
    parent_id: int | None = None
    position: int = 0
    in_menu: bool = True


class CategoryOut(ORM):
    id: int
    name: str
    slug: str
    parent_id: int | None
    position: int
    in_menu: bool


class VariantIn(BaseModel):
    id: int | None = None  # set to update an existing variant
    options: dict[str, str] = {}
    sku: str = ""
    price_pence: int = Field(gt=0)
    compare_at_pence: int | None = Field(default=None, gt=0)
    stock: int = Field(default=0, ge=0)
    low_stock_threshold: int = Field(default=3, ge=0)


class VariantOut(ORM):
    id: int
    options: dict
    sku: str
    price_pence: int
    compare_at_pence: int | None
    stock: int
    low_stock_threshold: int


class ProductIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    slug: str = Field(pattern=SLUG)
    description: str = ""
    category_id: int | None = None
    images: list[str] = []
    option_names: list[str] = []
    attributes: dict = {}
    status: ProductStatus = ProductStatus.draft
    variants: list[VariantIn] = Field(min_length=1)


class ProductOut(ORM):
    id: int
    title: str
    slug: str
    description: str
    category_id: int | None
    images: list[str]
    option_names: list[str]
    attributes: dict
    status: ProductStatus
    created_at: datetime
    variants: list[VariantOut]


class ProductCard(BaseModel):
    id: int
    title: str
    slug: str
    image: str | None
    price_from_pence: int
    compare_at_pence: int | None
    in_stock: bool
    category_id: int | None


class ProductPage(BaseModel):
    items: list[ProductCard]
    total: int


class StockAdjust(BaseModel):
    stock: int = Field(ge=0)
    low_stock_threshold: int | None = Field(default=None, ge=0)


class InventoryRow(BaseModel):
    variant_id: int
    product_id: int
    product_title: str
    options: dict
    sku: str
    stock: int
    low_stock_threshold: int
    low: bool


class ShippingRateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    price_pence: int = Field(ge=0)
    free_over_pence: int | None = Field(default=None, ge=0)
    min_days: int = Field(default=2, ge=0)
    max_days: int = Field(default=4, ge=0)
    is_pickup: bool = False


class ShippingRateOut(ShippingRateIn, ORM):
    id: int


class PromotionIn(BaseModel):
    code: str = Field(pattern=r"^[A-Z0-9_-]{3,40}$")
    percent_off: int = Field(default=0, ge=0, le=100)
    amount_off_pence: int = Field(default=0, ge=0)
    min_subtotal_pence: int = Field(default=0, ge=0)
    active: bool = True


class PromotionOut(PromotionIn, ORM):
    id: int
    uses: int


# ---- Orders -----------------------------------------------------------------

class Address(BaseModel):
    line1: str = Field(min_length=1, max_length=200)
    line2: str = ""
    city: str = Field(min_length=1, max_length=100)
    postcode: str = Field(min_length=5, max_length=14)  # GhanaPost GPS digital address, e.g. GA-123-4567


class CartLine(BaseModel):
    variant_id: int
    quantity: int = Field(ge=1, le=99)


class QuoteIn(BaseModel):
    items: list[CartLine] = Field(min_length=1)
    shipping_rate_id: int | None = None
    promo_code: str = ""


class QuoteLine(BaseModel):
    variant_id: int
    product_slug: str
    title: str
    options: dict
    image: str | None
    quantity: int
    unit_price_pence: int
    available: int


class QuoteOut(BaseModel):
    lines: list[QuoteLine]
    subtotal_pence: int
    discount_pence: int
    shipping_pence: int
    total_pence: int
    promo_valid: bool | None
    problems: list[str]


class CheckoutIn(QuoteIn):
    save_address: bool = False  # signed-in shoppers: add this address to their account
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(default="", max_length=40)
    address: Address | None = None  # not required for pickup
    shipping_rate_id: int


class CheckoutOut(BaseModel):
    order_number: int
    checkout_url: str | None  # None in dev mode (no Stripe key): the order is marked paid straight away


class OrderItemOut(ORM):
    id: int
    variant_id: int
    product_id: int
    title: str
    options: dict
    sku: str
    quantity: int
    unit_price_pence: int
    picked: bool


class OrderEventOut(ORM):
    status: str
    note: str
    notify_customer: bool
    created_at: datetime


class CustomerOut(ORM):
    id: int
    email: str
    name: str
    phone: str
    created_at: datetime


class OrderSummary(ORM):
    id: int
    number: int
    status: OrderStatus
    flagged: bool
    flag_reason: str
    total_pence: int
    created_at: datetime
    customer: CustomerOut
    is_pickup: bool


class OrderOut(OrderSummary):
    address: dict
    shipping_name: str
    shipping_pence: int
    subtotal_pence: int
    discount_pence: int
    promo_code: str
    tracking_number: str
    items: list[OrderItemOut]
    events: list[OrderEventOut]


class PublicOrder(BaseModel):
    """What a customer sees on the confirmation / tracking page."""
    number: int
    status: OrderStatus
    created_at: datetime
    shipping_name: str
    is_pickup: bool
    tracking_number: str
    subtotal_pence: int
    discount_pence: int
    shipping_pence: int
    total_pence: int
    items: list[OrderItemOut]
    updates: list[OrderEventOut]


class StatusChange(BaseModel):
    status: OrderStatus
    note: str = ""
    tracking_number: str | None = None
    notify_customer: bool = True


class FlagIn(BaseModel):
    flagged: bool
    reason: str = ""


class PickIn(BaseModel):
    order_item_id: int
    picked: bool


# ---- Returns & support ------------------------------------------------------

class ReturnLine(BaseModel):
    order_item_id: int
    quantity: int = Field(ge=1)


class ReturnCreate(BaseModel):
    order_number: int
    email: EmailStr
    items: list[ReturnLine] = Field(min_length=1)
    reason: str = Field(min_length=3, max_length=2000)
    kind: str = Field(default="refund", pattern="^(refund|exchange)$")


class ReturnOut(ORM):
    id: int
    order_id: int
    order_number: int
    items: list
    reason: str
    kind: str
    status: ReturnStatus
    refund_pence: int
    restocked: bool
    created_at: datetime


class ReturnUpdate(BaseModel):
    status: ReturnStatus
    restock: bool = True


class TicketCreate(BaseModel):
    email: EmailStr
    name: str = ""
    order_number: int | None = None
    subject: str = Field(min_length=3, max_length=200)
    message: str = Field(min_length=3, max_length=5000)


class TicketOut(ORM):
    id: int
    email: str
    name: str
    order_number: int | None
    subject: str
    status: TicketStatus
    messages: list
    created_at: datetime


class TicketReply(BaseModel):
    message: str = Field(min_length=1, max_length=5000)
    close: bool = False


# ---- Bookings ---------------------------------------------------------------

class BookingCreate(BaseModel):
    product_id: int | None = None
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str = Field(default="", max_length=40)
    starts_at: datetime
    notes: str = Field(default="", max_length=2000)


class BookingOut(ORM):
    id: int
    product_id: int | None
    product_title: str
    name: str
    email: str
    phone: str
    starts_at: datetime
    notes: str
    status: BookingStatus
    store_note: str
    created_at: datetime


class BookingUpdate(BaseModel):
    status: BookingStatus
    store_note: str = Field(default="", max_length=2000)


# ---- Dashboard --------------------------------------------------------------

class Overview(BaseModel):
    sales_today_pence: int
    sales_30d_pence: int
    orders_30d: int
    to_fulfil: int
    flagged_orders: list[OrderSummary]
    pending_orders: list[OrderSummary]
    low_stock: list[InventoryRow]
    open_tickets: int
    open_returns: int
    pending_bookings: int


class BestSeller(BaseModel):
    product_id: int
    title: str
    units: int
    revenue_pence: int


class DayTotal(BaseModel):
    day: str
    revenue_pence: int
    orders: int


class Report(BaseModel):
    days: int
    revenue_pence: int
    orders: int
    average_order_pence: int
    refunds_pence: int
    abandoned_checkouts: int
    abandoned_value_pence: int
    unresolved_orders: int
    best_sellers: list[BestSeller]
    daily: list[DayTotal]


class StorefrontOut(BaseModel):
    store: StoreOut
    categories: list[CategoryOut]
    shipping_rates: list[ShippingRateOut]


# ---- Shopper accounts -------------------------------------------------------

class ShopperRegister(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class SavedAddress(Address):
    label: str = Field(default="Home", max_length=40)


class ShopperUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(default="", max_length=40)
    addresses: list[SavedAddress] = Field(default=[], max_length=10)


class ShopperOut(ORM):
    id: int
    email: str
    name: str
    phone: str
    addresses: list[SavedAddress]
    created_at: datetime


class ShopperOrder(BaseModel):
    number: int
    status: OrderStatus
    created_at: datetime
    total_pence: int
    item_count: int
    first_item: str

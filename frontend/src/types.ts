export type Template = 'retail' | 'cars' | 'services'
export type OrderStatus =
  | 'pending_payment' | 'paid' | 'picking' | 'packed' | 'shipped'
  | 'ready_for_pickup' | 'delivered' | 'cancelled' | 'refunded'
export type ProductStatus = 'draft' | 'active' | 'archived'

export interface Store {
  id: number
  slug: string
  name: string
  template: Template
  tagline: string
  contact_email: string
  delivery_info: string
  returns_policy: string
  returns_window_days: number
  bookings_enabled: boolean
  whatsapp: string
}

export interface Category {
  id: number
  name: string
  slug: string
  parent_id: number | null
  position: number
  in_menu: boolean
}

export interface Variant {
  id?: number
  options: Record<string, string>
  sku: string
  price_pence: number
  compare_at_pence: number | null
  stock: number
  low_stock_threshold: number
}

export interface Product {
  id: number
  title: string
  slug: string
  description: string
  category_id: number | null
  images: string[]
  option_names: string[]
  attributes: Record<string, string | number>
  status: ProductStatus
  created_at: string
  variants: Variant[]
}

export interface ProductCard {
  id: number
  title: string
  slug: string
  image: string | null
  price_from_pence: number
  compare_at_pence: number | null
  in_stock: boolean
  category_id: number | null
}

export interface ShippingRate {
  id: number
  name: string
  price_pence: number
  free_over_pence: number | null
  min_days: number
  max_days: number
  is_pickup: boolean
}

export interface Storefront {
  store: Store
  categories: Category[]
  shipping_rates: ShippingRate[]
}

export interface CartLine {
  variant_id: number
  quantity: number
}

export interface QuoteLine {
  variant_id: number
  product_slug: string
  title: string
  options: Record<string, string>
  image: string | null
  quantity: number
  unit_price_pence: number
  available: number
}

export interface Quote {
  lines: QuoteLine[]
  subtotal_pence: number
  discount_pence: number
  shipping_pence: number
  total_pence: number
  promo_valid: boolean | null
  problems: string[]
}

export interface Customer {
  id: number
  email: string
  name: string
  phone: string
  created_at: string
}

export interface OrderItem {
  id: number
  variant_id: number
  product_id: number
  title: string
  options: Record<string, string>
  sku: string
  quantity: number
  unit_price_pence: number
  picked: boolean
}

export interface OrderEvent {
  status: string
  note: string
  notify_customer: boolean
  created_at: string
}

export interface OrderSummary {
  id: number
  number: number
  status: OrderStatus
  flagged: boolean
  flag_reason: string
  total_pence: number
  created_at: string
  customer: Customer
  is_pickup: boolean
}

export interface Order extends OrderSummary {
  address: { line1?: string; line2?: string; city?: string; postcode?: string }
  shipping_name: string
  shipping_pence: number
  subtotal_pence: number
  discount_pence: number
  promo_code: string
  tracking_number: string
  items: OrderItem[]
  events: OrderEvent[]
}

export interface PublicOrder {
  number: number
  status: OrderStatus
  created_at: string
  shipping_name: string
  is_pickup: boolean
  tracking_number: string
  subtotal_pence: number
  discount_pence: number
  shipping_pence: number
  total_pence: number
  items: OrderItem[]
  updates: OrderEvent[]
}

export interface InventoryRow {
  variant_id: number
  product_id: number
  product_title: string
  options: Record<string, string>
  sku: string
  stock: number
  low_stock_threshold: number
  low: boolean
}

export interface Overview {
  sales_today_pence: number
  sales_30d_pence: number
  orders_30d: number
  to_fulfil: number
  flagged_orders: OrderSummary[]
  pending_orders: OrderSummary[]
  low_stock: InventoryRow[]
  open_tickets: number
  open_returns: number
  pending_bookings: number
}

export interface Promotion {
  id: number
  code: string
  percent_off: number
  amount_off_pence: number
  min_subtotal_pence: number
  active: boolean
  uses: number
}

export interface ReturnRequest {
  id: number
  order_id: number
  items: { order_item_id: number; quantity: number }[]
  reason: string
  kind: 'refund' | 'exchange'
  status: 'requested' | 'approved' | 'received' | 'refunded' | 'rejected'
  refund_pence: number
  restocked: boolean
  created_at: string
}

export interface Ticket {
  id: number
  email: string
  name: string
  order_number: number | null
  subject: string
  status: 'open' | 'closed'
  messages: { from: 'customer' | 'store'; body: string; at: string }[]
  created_at: string
}

export interface Report {
  days: number
  revenue_pence: number
  orders: number
  average_order_pence: number
  refunds_pence: number
  abandoned_checkouts: number
  abandoned_value_pence: number
  unresolved_orders: number
  best_sellers: { product_id: number; title: string; units: number; revenue_pence: number }[]
  daily: { day: string; revenue_pence: number; orders: number }[]
}

export interface ProductPage {
  items: ProductCard[]
  total: number
}

export interface SavedAddress {
  label: string
  line1: string
  line2: string
  city: string
  postcode: string
}

export interface Shopper {
  id: number
  email: string
  name: string
  phone: string
  addresses: SavedAddress[]
  created_at: string
}

export interface ShopperOrder {
  number: number
  status: OrderStatus
  created_at: string
  total_pence: number
  item_count: number
  first_item: string
}

export type BookingStatus = 'requested' | 'confirmed' | 'declined' | 'cancelled' | 'completed'

export interface Booking {
  id: number
  product_id: number | null
  product_title: string
  name: string
  email: string
  phone: string
  starts_at: string
  notes: string
  status: BookingStatus
  store_note: string
  created_at: string
}

import type { ReactNode } from 'react'
import { statusLabel } from './api'
import type { OrderStatus } from './types'

export function ErrorBox({ error }: { error: string | null | undefined }) {
  if (!error) return null
  return (
    <div className="alert alert-error" role="alert">
      {error}
    </div>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p className="muted" role="status">
      {label}
    </p>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

const ORDER_TONE: Record<OrderStatus, string> = {
  pending_payment: 'badge-warn',
  paid: 'badge-teal',
  picking: 'badge-teal',
  packed: 'badge-teal',
  shipped: 'badge-success',
  ready_for_pickup: 'badge-success',
  delivered: 'badge-success',
  cancelled: '',
  refunded: '',
}

export function OrderBadge({ status }: { status: OrderStatus }) {
  const label = status === 'pending_payment' ? 'Awaiting payment' : statusLabel(status)
  return <span className={`badge ${ORDER_TONE[status]}`}>{label}</span>
}

export function Icon({ name, size = 20 }: { name: 'menu' | 'cart' | 'search' | 'flag' | 'close'; size?: number }) {
  const paths = {
    menu: 'M4 6h16M4 12h16M4 18h16',
    cart: 'M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6.2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4.3-4.3',
    flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
    close: 'M6 6l12 12M18 6 6 18',
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

import type { CartLine } from './types'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export const auth = {
  get token() {
    return localStorage.getItem('token')
  },
  set(token: string | null) {
    if (token) localStorage.setItem('token', token)
    else localStorage.removeItem('token')
  },
}

/** Shopper sign-in, one per store (separate from the business owner's login). */
export const shopperAuth = {
  key: (slug: string) => `shopper:${slug}`,
  get: (slug: string) => localStorage.getItem(shopperAuth.key(slug)),
  set(slug: string, token: string | null) {
    if (token) localStorage.setItem(shopperAuth.key(slug), token)
    else localStorage.removeItem(shopperAuth.key(slug))
    window.dispatchEvent(new Event('shopper'))
  },
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  // Storefront calls pass the shopper's token; everything else uses the business login.
  const token = options.token !== undefined ? options.token : path.startsWith('/shop/') ? null : auth.token
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`/api${path}`, {
    method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && token && token === auth.token) auth.set(null)
    const detail = data?.detail
    const message = Array.isArray(detail)
      ? detail.map((d: { loc: string[]; msg: string }) => `${d.loc.at(-1)}: ${d.msg}`).join('; ')
      : detail ?? `Request failed (${res.status})`
    throw new ApiError(res.status, message)
  }
  return data as T
}

/** Upload one photo for a store; returns the URL to save on the product. */
export async function uploadPhoto(storeId: number, file: File): Promise<string> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(`/api/admin/${storeId}/uploads`, {
    method: 'POST', body: form, headers: auth.token ? { Authorization: `Bearer ${auth.token}` } : {},
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.detail ?? `Upload failed (${res.status})`)
  return data.url
}

/** A wa.me link for a Ghana number ("024 123 4567" or "+233 24 123 4567"), with a message typed in. */
export function whatsappLink(number: string, text: string) {
  let digits = number.replace(/\D/g, '')
  if (digits.startsWith('0')) digits = '233' + digits.slice(1)
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

export const BRAND = 'Reachora Ghana'
export const LOCALE = 'en-GH'

/** Prices are stored in pesewas (1/100 of a cedi); the "pence" names in the API are historical. */
export const cedis = (pesewas: number) =>
  new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'GHS', currencyDisplay: 'symbol' }).format(pesewas / 100)

/** Parse "12.50" or "GH₵12.50" into pesewas. */
export const toPence = (value: string) => Math.round(parseFloat(value.replace(/[^0-9.]/g, '')) * 100)

export const optionLabel = (options: Record<string, string>) => Object.values(options).join(' / ')

export const statusLabel = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Basket lives in the browser, one per store.
export const cart = {
  key: (slug: string) => `cart:${slug}`,
  get(slug: string): CartLine[] {
    try {
      return JSON.parse(localStorage.getItem(this.key(slug)) ?? '[]')
    } catch {
      return []
    }
  },
  set(slug: string, lines: CartLine[]) {
    localStorage.setItem(this.key(slug), JSON.stringify(lines.filter((l) => l.quantity > 0)))
    window.dispatchEvent(new Event('cart'))
  },
  add(slug: string, variant_id: number, quantity: number) {
    const lines = this.get(slug)
    const line = lines.find((l) => l.variant_id === variant_id)
    if (line) line.quantity += quantity
    else lines.push({ variant_id, quantity })
    this.set(slug, lines)
  },
}

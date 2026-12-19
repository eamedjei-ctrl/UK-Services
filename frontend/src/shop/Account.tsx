import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, dateTime, cedis, shopperAuth } from '../api'
import { Empty, ErrorBox, Loading, OrderBadge } from '../components'
import { useAction } from '../hooks'
import type { SavedAddress, Shopper, ShopperOrder } from '../types'
import { useShop } from './ShopLayout'

/** The signed-in shopper for this store, or null. Re-checks when they sign in or out. */
export function useShopper(slug: string) {
  const [shopper, setShopper] = useState<Shopper | null>(null)
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    const load = () => {
      const token = shopperAuth.get(slug)
      if (!token) { setShopper(null); setChecked(true); return }
      api<Shopper>(`/shop/${slug}/account`, { token })
        .then(setShopper)
        .catch(() => { shopperAuth.set(slug, null) })
        .finally(() => setChecked(true))
    }
    load()
    window.addEventListener('shopper', load)
    return () => window.removeEventListener('shopper', load)
  }, [slug])
  return { shopper, setShopper, checked }
}

export default function Account() {
  const { slug } = useShop()
  const { shopper, setShopper, checked } = useShopper(slug)
  if (!checked) return <Loading />
  return shopper ? <Dashboard shopper={shopper} onChange={setShopper} /> : <SignIn />
}

function SignIn() {
  const { slug, base, store } = useShop()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const { busy, error, run } = useAction()
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      const body = mode === 'login' ? { email: form.email, password: form.password } : form
      const { access_token } = await api<{ access_token: string }>(`/shop/${slug}/account/${mode}`, { body, token: null })
      shopperAuth.set(slug, access_token)
      const next = params.get('next')
      if (next === 'checkout') navigate(`${base}/checkout`)
    })
  }

  return (
    <div style={{ maxWidth: 440, margin: '0 auto' }}>
      <form className="card" onSubmit={submit}>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" className="tab" aria-selected={mode === 'login'} onClick={() => setMode('login')}>Sign in</button>
          <button type="button" role="tab" className="tab" aria-selected={mode === 'register'} onClick={() => setMode('register')}>Create account</button>
        </div>
        <h1 style={{ fontSize: '1.375rem' }}>{mode === 'login' ? `Sign in to ${store.name}` : 'Create your account'}</h1>
        {mode === 'register' && <p className="muted small">Check out faster, save addresses and track all your orders in one place.</p>}
        <ErrorBox error={error} />
        {mode === 'register' && (
          <div className="field"><label htmlFor="an">Full name</label><input id="an" required autoComplete="name" value={form.name} onChange={set('name')} /></div>
        )}
        <div className="field"><label htmlFor="ae">Email</label><input id="ae" type="email" required autoComplete="email" value={form.email} onChange={set('email')} /></div>
        <div className="field">
          <label htmlFor="ap">Password</label>
          <input id="ap" type="password" required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={set('password')} />
          {mode === 'register' && <div className="hint">At least 8 characters.</div>}
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
      <p className="small muted" style={{ textAlign: 'center', marginTop: 16 }}>
        You don't need an account to order. <Link to={`${base}/help`}>Track a guest order</Link>
      </p>
    </div>
  )
}

const blankAddress: SavedAddress = { label: 'Home', line1: '', line2: '', city: '', postcode: '' }

function Dashboard({ shopper, onChange }: { shopper: Shopper; onChange: (s: Shopper) => void }) {
  const { slug, base } = useShop()
  const token = shopperAuth.get(slug)
  const [tab, setTab] = useState<'orders' | 'details' | 'addresses'>('orders')
  const [orders, setOrders] = useState<ShopperOrder[] | null>(null)
  const [ordersError, setOrdersError] = useState<string | null>(null)
  const action = useAction()
  const [saved, setSaved] = useState(false)
  const [details, setDetails] = useState({ name: shopper.name, phone: shopper.phone })
  const [editing, setEditing] = useState<{ index: number; address: SavedAddress } | null>(null)

  useEffect(() => {
    api<ShopperOrder[]>(`/shop/${slug}/account/orders`, { token }).then(setOrders).catch((e) => setOrdersError(e.message))
  }, [slug, token])

  const save = (patch: Partial<Pick<Shopper, 'name' | 'phone' | 'addresses'>>) =>
    action.run(async () => {
      const body = { name: shopper.name, phone: shopper.phone, addresses: shopper.addresses, ...patch }
      onChange(await api<Shopper>(`/shop/${slug}/account`, { method: 'PUT', body, token }))
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    })

  const saveAddress = (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    const list = [...shopper.addresses]
    if (editing.index === -1) list.push(editing.address)
    else list[editing.index] = editing.address
    save({ addresses: list }).then(() => setEditing(null))
  }

  return (
    <div style={{ maxWidth: 860, margin: '0 auto' }}>
      <div className="spread" style={{ marginBottom: 12 }}>
        <div>
          <h1 style={{ margin: 0 }}>Hello, {shopper.name.split(' ')[0]}</h1>
          <p className="muted small" style={{ margin: 0 }}>{shopper.email}</p>
        </div>
        <button className="btn btn-sm" onClick={() => shopperAuth.set(slug, null)}>Sign out</button>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" className="tab" aria-selected={tab === 'orders'} onClick={() => setTab('orders')}>Orders</button>
        <button role="tab" className="tab" aria-selected={tab === 'addresses'} onClick={() => setTab('addresses')}>Addresses</button>
        <button role="tab" className="tab" aria-selected={tab === 'details'} onClick={() => setTab('details')}>Your details</button>
      </div>
      <ErrorBox error={action.error} />
      {saved && <div className="alert alert-success" role="status">Saved.</div>}

      {tab === 'orders' && (
        <>
          <ErrorBox error={ordersError} />
          {!orders ? <Loading /> : !orders.length ? (
            <div className="card"><Empty>No orders yet. <Link to={`${base}/shop`}>Start shopping</Link></Empty></div>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {orders.map((o) => (
                <Link key={o.number} to={`${base}/order/${o.number}?email=${encodeURIComponent(shopper.email)}`} className="card spread" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div>
                    <strong>Order #{o.number}</strong>
                    <div className="small muted">{dateTime(o.created_at)} · {o.first_item}{o.item_count > 1 && ` + ${o.item_count - 1} more`}</div>
                  </div>
                  <div className="row"><OrderBadge status={o.status} /><strong>{cedis(o.total_pence)}</strong></div>
                </Link>
              ))}
            </div>
          )}
          <p className="small muted" style={{ marginTop: 14 }}>
            Ordered as a guest before you made this account? <Link to={`${base}/help`}>Look it up with your order number</Link>.
          </p>
        </>
      )}

      {tab === 'addresses' && (
        <div className="stack">
          {shopper.addresses.length === 0 && !editing && <div className="card"><Empty>No saved addresses. They're added when you tick "Save this address" at checkout, or you can add one here.</Empty></div>}
          <div className="grid-2">
            {shopper.addresses.map((a, i) => (
              <div className="card" key={i}>
                <strong>{a.label}</strong>
                <address style={{ fontStyle: 'normal', margin: '6px 0 12px' }}>{a.line1}<br />{a.line2 && <>{a.line2}<br /></>}{a.city}<br />{a.postcode}</address>
                <div className="row">
                  <button className="btn btn-sm" onClick={() => setEditing({ index: i, address: a })}>Edit</button>
                  <button className="btn btn-sm btn-danger" onClick={() => save({ addresses: shopper.addresses.filter((_, j) => j !== i) })}>Remove</button>
                </div>
              </div>
            ))}
          </div>
          {editing ? (
            <form className="card" onSubmit={saveAddress}>
              <h2>{editing.index === -1 ? 'Add address' : 'Edit address'}</h2>
              {([
                ['label', 'Label (e.g. Home, Work)', 'off'], ['line1', 'Address line 1', 'address-line1'], ['line2', 'Address line 2 (optional)', 'address-line2'],
                ['city', 'Town or city', 'address-level2'], ['postcode', 'Digital address (GhanaPost GPS)', 'postal-code'],
              ] as const).map(([k, label, ac]) => (
                <div className="field" key={k}>
                  <label htmlFor={`ad-${k}`}>{label}</label>
                  <input id={`ad-${k}`} autoComplete={ac} required={k !== 'line2'} value={editing.address[k]}
                    onChange={(e) => setEditing({ ...editing, address: { ...editing.address, [k]: e.target.value } })} />
                </div>
              ))}
              <div className="row">
                <button className="btn btn-primary" disabled={action.busy}>Save address</button>
                <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </form>
          ) : shopper.addresses.length < 10 && (
            <div><button className="btn" onClick={() => setEditing({ index: -1, address: { ...blankAddress, label: shopper.addresses.length ? 'Work' : 'Home' } })}>Add address</button></div>
          )}
        </div>
      )}

      {tab === 'details' && (
        <form className="card" style={{ maxWidth: 480 }} onSubmit={(e) => { e.preventDefault(); save(details) }}>
          <div className="field"><label htmlFor="dn">Full name</label><input id="dn" required autoComplete="name" value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="de">Email</label><input id="de" value={shopper.email} disabled /><div className="hint">Contact us to change your email.</div></div>
          <div className="field"><label htmlFor="dp">Phone <span className="muted">(optional)</span></label><input id="dp" type="tel" autoComplete="tel" value={details.phone} onChange={(e) => setDetails({ ...details, phone: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={action.busy}>Save details</button>
        </form>
      )}
    </div>
  )
}

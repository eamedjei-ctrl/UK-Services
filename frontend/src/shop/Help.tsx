import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, dateTime, cedis, optionLabel, statusLabel } from '../api'
import { ErrorBox, Loading, OrderBadge } from '../components'
import { useAction, useApi } from '../hooks'
import type { PublicOrder } from '../types'
import { useShop } from './ShopLayout'

const CUSTOMER_STEPS = ['paid', 'picking', 'packed', 'shipped', 'delivered']

export function OrderStatusPage() {
  const { slug, base } = useShop()
  const { number } = useParams()
  const [params] = useSearchParams()
  const email = params.get('email') ?? ''
  const isNew = params.get('new') === '1'
  const { data: o, error, loading, reload } = useApi<PublicOrder>(`/shop/${slug}/orders/${number}?email=${encodeURIComponent(email)}`)

  if (loading && !o) return <Loading />
  if (error || !o) return <><ErrorBox error={error} /><Link to={`${base}/help`}>Look up an order</Link></>

  const step = CUSTOMER_STEPS.indexOf(o.status === 'ready_for_pickup' ? 'shipped' : o.status)
  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }} className="stack">
      {isNew && (
        <div className="alert alert-success" role="status">
          <strong>Thank you! Your order is confirmed.</strong><br />We've emailed a confirmation to {email}.
        </div>
      )}
      <div className="spread">
        <h1 style={{ margin: 0 }}>Order #{o.number}</h1>
        <OrderBadge status={o.status} />
      </div>
      {o.status === 'pending_payment' && (
        <div className="alert alert-warn">We're waiting for your payment to be confirmed. <button className="link-btn" onClick={reload}>Refresh</button></div>
      )}
      {step >= 0 && (
        <ol className="row" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 8 }} aria-label="Order progress">
          {CUSTOMER_STEPS.map((s, i) => (
            <li key={s} className={`badge ${i <= step ? 'badge-success' : ''}`} aria-current={i === step ? 'step' : undefined}>
              {s === 'shipped' && o.is_pickup ? 'Ready to collect' : statusLabel(s)}
            </li>
          ))}
        </ol>
      )}
      <div className="card">
        <h2>{o.is_pickup ? 'Collection' : 'Delivery'}</h2>
        <p style={{ margin: 0 }}>{o.shipping_name}{o.tracking_number && <> · Tracking number <strong>{o.tracking_number}</strong></>}</p>
      </div>
      <div className="card">
        <h2>Items</h2>
        {o.items.map((i) => (
          <div key={i.id} className="summary-line"><span>{i.quantity} × {i.title} <span className="muted">{optionLabel(i.options)}</span></span><span>{cedis(i.unit_price_pence * i.quantity)}</span></div>
        ))}
        <hr style={{ border: 0, borderTop: '1px solid var(--border)' }} />
        <div className="summary-line"><span>Subtotal</span><span>{cedis(o.subtotal_pence)}</span></div>
        {o.discount_pence > 0 && <div className="summary-line"><span>Discount</span><span>−{cedis(o.discount_pence)}</span></div>}
        <div className="summary-line"><span>Delivery</span><span>{o.shipping_pence ? cedis(o.shipping_pence) : 'Free'}</span></div>
        <div className="summary-line summary-total"><span>Total</span><span>{cedis(o.total_pence)}</span></div>
      </div>
      {o.updates.length > 0 && (
        <div className="card">
          <h2>Updates</h2>
          <ul className="timeline">
            {[...o.updates].reverse().map((u, i) => <li key={i}><div className="small muted">{dateTime(u.created_at)}</div>{u.note}</li>)}
          </ul>
        </div>
      )}
      {o.status === 'delivered' && <ReturnForm order={o} email={email} onDone={reload} />}
      <p className="small">Need help? <Link to={`${base}/help#contact`}>Contact us</Link> and quote order #{o.number}.</p>
    </div>
  )
}

function ReturnForm({ order, email, onDone }: { order: PublicOrder; email: string; onDone: () => void }) {
  const { slug } = useShop()
  const action = useAction()
  const [open, setOpen] = useState(false)
  const [qty, setQty] = useState<Record<number, number>>({})
  const [reason, setReason] = useState('')
  const [kind, setKind] = useState<'refund' | 'exchange'>('refund')
  const [done, setDone] = useState(false)

  if (done) return <div className="alert alert-success">Return requested. We'll email you with the next steps.</div>
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>Return or exchange items</button>

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const items = Object.entries(qty).filter(([, q]) => q > 0).map(([id, q]) => ({ order_item_id: Number(id), quantity: q }))
    if (!items.length) return action.setError('Choose at least one item to return.')
    action.run(async () => {
      await api(`/shop/${slug}/returns`, { body: { order_number: order.number, email, items, reason, kind } })
      setDone(true)
      onDone()
    })
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Return or exchange</h2>
      <ErrorBox error={action.error} />
      {order.items.map((i) => (
        <div key={i.id} className="spread field">
          <label htmlFor={`rq${i.id}`} style={{ margin: 0, fontWeight: 500 }}>{i.title} <span className="muted">{optionLabel(i.options)}</span></label>
          <select id={`rq${i.id}`} style={{ width: 100 }} value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Number(e.target.value) })}>
            {Array.from({ length: i.quantity + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      ))}
      <div className="field">
        <label htmlFor="kind">I'd like</label>
        <select id="kind" value={kind} onChange={(e) => setKind(e.target.value as 'refund' | 'exchange')}>
          <option value="refund">A refund</option><option value="exchange">An exchange</option>
        </select>
      </div>
      <div className="field"><label htmlFor="reason">Reason</label><textarea id="reason" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'exchange' ? 'e.g. Too small, please send a size L' : 'e.g. Not as expected'} /></div>
      <button className="btn btn-primary" disabled={action.busy}>Request return</button>
    </form>
  )
}

export function Help() {
  const { slug, base, store } = useShop()
  const navigate = useNavigate()
  const [lookup, setLookup] = useState({ number: '', email: '' })
  const action = useAction()
  const [sent, setSent] = useState(false)
  const [msg, setMsg] = useState({ name: '', email: '', order_number: '', subject: '', message: '' })
  const setM = (k: keyof typeof msg) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setMsg({ ...msg, [k]: e.target.value })

  const contact = (e: FormEvent) => {
    e.preventDefault()
    action.run(async () => {
      await api(`/shop/${slug}/contact`, { body: { ...msg, order_number: msg.order_number ? Number(msg.order_number) : null } })
      setSent(true)
    })
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }} className="stack">
      <h1>Help</h1>
      <form className="card" onSubmit={(e) => { e.preventDefault(); navigate(`${base}/order/${lookup.number}?email=${encodeURIComponent(lookup.email)}`) }}>
        <h2>Track an order</h2>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ width: 150 }}><label htmlFor="ln">Order number</label><input id="ln" required inputMode="numeric" value={lookup.number} onChange={(e) => setLookup({ ...lookup, number: e.target.value.replace(/\D/g, '') })} /></div>
          <div style={{ flex: 1, minWidth: 200 }}><label htmlFor="le">Email</label><input id="le" type="email" required value={lookup.email} onChange={(e) => setLookup({ ...lookup, email: e.target.value })} /></div>
          <button className="btn btn-primary">Find order</button>
        </div>
        <p className="small muted" style={{ marginTop: 10, marginBottom: 0 }}>You can start a return from your order page once it's delivered.</p>
      </form>

      <section className="card" id="returns">
        <h2>Delivery</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>{store.delivery_info}</p>
        <h2>Returns</h2>
        <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{store.returns_policy}</p>
      </section>

      <form className="card" id="contact" onSubmit={contact}>
        <h2>Contact us</h2>
        {sent ? <div className="alert alert-success" role="status">Thanks, we've got your message and will reply by email.</div> : <>
          <ErrorBox error={action.error} />
          <div className="row">
            <div style={{ flex: 1, minWidth: 200 }}><label htmlFor="cn">Name</label><input id="cn" autoComplete="name" value={msg.name} onChange={setM('name')} /></div>
            <div style={{ flex: 1, minWidth: 200 }}><label htmlFor="cem">Email</label><input id="cem" type="email" required autoComplete="email" value={msg.email} onChange={setM('email')} /></div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <div style={{ flex: 2, minWidth: 200 }}><label htmlFor="cs">Subject</label><input id="cs" required minLength={3} value={msg.subject} onChange={setM('subject')} /></div>
            <div style={{ flex: 1, minWidth: 140 }}><label htmlFor="co">Order number <span className="muted">(optional)</span></label><input id="co" inputMode="numeric" value={msg.order_number} onChange={setM('order_number')} /></div>
          </div>
          <div className="field" style={{ marginTop: 14 }}><label htmlFor="cm">Message</label><textarea id="cm" required minLength={3} value={msg.message} onChange={setM('message')} /></div>
          <button className="btn btn-primary" disabled={action.busy}>Send message</button>
        </>}
      </form>
    </div>
  )
}

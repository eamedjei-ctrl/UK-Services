import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, dateTime, cedis, optionLabel, statusLabel } from '../api'
import { Empty, ErrorBox, Icon, Loading, OrderBadge } from '../components'
import { useAction, useApi } from '../hooks'
import type { Order, OrderStatus, OrderSummary } from '../types'
import { useAdmin } from './AdminLayout'

const FILTERS: { label: string; query: string }[] = [
  { label: 'To fulfil', query: 'status=paid' },
  { label: 'Picking', query: 'status=picking' },
  { label: 'Packed', query: 'status=packed' },
  { label: 'Flagged', query: 'flagged=true' },
  { label: 'Awaiting payment', query: 'status=pending_payment' },
  { label: 'Shipped', query: 'status=shipped' },
  { label: 'All', query: '' },
]

export function Orders() {
  const { store, base } = useAdmin()
  const navigate = useNavigate()
  const [filter, setFilter] = useState(FILTERS[0].query)
  const [q, setQ] = useState('')
  const query = [filter, q && `q=${encodeURIComponent(q)}`].filter(Boolean).join('&')
  const { data, error, loading } = useApi<OrderSummary[]>(`/admin/${store.id}/orders?${query}`)

  return (
    <>
      <div className="page-head"><h1>Orders</h1></div>
      <div className="tabs" role="tablist">
        {FILTERS.map((f) => (
          <button key={f.label} role="tab" className="tab" aria-selected={filter === f.query}
            onClick={() => setFilter(f.query)}>{f.label}</button>
        ))}
      </div>
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="oq" className="sr-only">Search orders</label>
        <input id="oq" type="search" placeholder="Search by order number, name or email" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ErrorBox error={error} />
      <div className="card card-tight">
        {loading && !data ? <div style={{ padding: 16 }}><Loading /></div> : !data?.length ? <Empty>No orders here.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th>Delivery</th><th className="num">Total</th></tr>
              </thead>
              <tbody>
                {data.map((o) => (
                  <tr key={o.id} className="clickable" onClick={() => navigate(`${base}/orders/${o.number}`)}>
                    <td>
                      <Link to={`${base}/orders/${o.number}`}>#{o.number}</Link>
                      {o.flagged && <span className="badge badge-warn" style={{ marginLeft: 8 }} title={o.flag_reason}><Icon name="flag" size={12} />Flagged</span>}
                    </td>
                    <td>{dateTime(o.created_at)}</td>
                    <td>{o.customer.name}<div className="small muted">{o.customer.email}</div></td>
                    <td><OrderBadge status={o.status} /></td>
                    <td>{o.is_pickup ? 'Collection' : 'Delivery'}</td>
                    <td className="num">{cedis(o.total_pence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

/** The next step(s) staff can take from each status. */
const NEXT: Partial<Record<OrderStatus, { status: OrderStatus; label: string }[]>> = {
  pending_payment: [{ status: 'paid', label: 'Mark as paid' }],
  packed: [{ status: 'shipped', label: 'Mark as shipped' }, { status: 'ready_for_pickup', label: 'Ready for collection' }],
  shipped: [{ status: 'delivered', label: 'Mark as delivered' }],
  ready_for_pickup: [{ status: 'delivered', label: 'Mark as collected' }],
}

export function OrderDetail() {
  const { store, base, refreshCounts } = useAdmin()
  const { number } = useParams()
  const { data: order, setData, error, loading } = useApi<Order>(`/admin/${store.id}/orders/${number}`)
  const action = useAction()
  const [tracking, setTracking] = useState('')
  const [message, setMessage] = useState('')
  const [flagReason, setFlagReason] = useState('')

  if (loading && !order) return <Loading />
  if (error || !order) return <ErrorBox error={error} />

  const path = `/admin/${store.id}/orders/${order.number}`
  const send = (sub: string, body: unknown) =>
    action.run(async () => {
      setData(await api<Order>(`${path}/${sub}`, { body }))
      refreshCounts()
    })
  const allPicked = order.items.every((i) => i.picked)
  const canPick = ['paid', 'picking'].includes(order.status)
  const canCancel = ['pending_payment', 'paid', 'picking'].includes(order.status)
  const next = NEXT[order.status] ?? []

  return (
    <>
      <p className="small"><Link to={`${base}/orders`}>← Orders</Link></p>
      <div className="page-head">
        <div>
          <h1>Order #{order.number}</h1>
          <div className="row"><OrderBadge status={order.status} /><span className="muted small">{dateTime(order.created_at)}</span></div>
        </div>
        <div className="row">
          {canCancel && (
            <button className="btn btn-danger" disabled={action.busy}
              onClick={() => window.confirm(`Cancel order #${order.number}? ${order.status !== 'pending_payment' ? 'The customer will be refunded and stock returned.' : ''}`)
                && send('status', { status: 'cancelled' })}>Cancel order</button>
          )}
        </div>
      </div>
      <ErrorBox error={action.error} />
      {order.flagged && (
        <div className="alert alert-warn spread">
          <span><strong>Flagged:</strong> {order.flag_reason || 'Needs attention'}</span>
          <button className="btn btn-sm" onClick={() => send('flag', { flagged: false })}>Resolve</button>
        </div>
      )}

      <div className="checkout">
        <div className="stack">
          <div className="card card-tight">
            <div className="panel-head">
              <h2>{canPick ? 'Pick list' : 'Items'}</h2>
              {canPick && <span className="small muted">{order.items.filter((i) => i.picked).length} of {order.items.length} picked</span>}
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr>{canPick && <th>Picked</th>}<th>Item</th><th>SKU</th><th className="num">Qty</th><th className="num">Price</th></tr></thead>
                <tbody>
                  {order.items.map((i) => (
                    <tr key={i.id}>
                      {canPick && (
                        <td>
                          <input type="checkbox" checked={i.picked} aria-label={`Picked ${i.title}`}
                            onChange={(e) => send('pick', { order_item_id: i.id, picked: e.target.checked })} />
                        </td>
                      )}
                      <td>{i.title}<div className="small muted">{optionLabel(i.options)}</div></td>
                      <td className="small">{i.sku}</td>
                      <td className="num">{i.quantity}</td>
                      <td className="num">{cedis(i.unit_price_pence * i.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ padding: 16 }}>
              <div className="summary-line"><span>Subtotal</span><span>{cedis(order.subtotal_pence)}</span></div>
              {order.discount_pence > 0 && <div className="summary-line"><span>Discount ({order.promo_code})</span><span>−{cedis(order.discount_pence)}</span></div>}
              <div className="summary-line"><span>{order.shipping_name}</span><span>{cedis(order.shipping_pence)}</span></div>
              <div className="summary-line summary-total"><span>Total</span><span>{cedis(order.total_pence)}</span></div>
            </div>
          </div>

          <div className="card">
            <h2>Next step</h2>
            {canPick && (
              <div className="row">
                <button className="btn btn-primary" disabled={!allPicked || action.busy}
                  onClick={() => send('status', { status: 'packed' })}>Mark as packed</button>
                {!allPicked && <span className="small muted">Tick off every item first.</span>}
              </div>
            )}
            {order.status === 'packed' && !order.is_pickup && (
              <div className="field" style={{ maxWidth: 360 }}>
                <label htmlFor="tracking">Tracking number</label>
                <input id="tracking" value={tracking || order.tracking_number} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. rider name or courier tracking number" />
              </div>
            )}
            <div className="row">
              {next.filter((n) => !(n.status === 'shipped' && order.is_pickup) && !(n.status === 'ready_for_pickup' && !order.is_pickup)).map((n) => (
                <button key={n.status} className="btn btn-primary" disabled={action.busy}
                  onClick={() => send('status', { status: n.status, tracking_number: n.status === 'shipped' ? tracking || order.tracking_number : undefined })}>
                  {n.label}
                </button>
              ))}
            </div>
            {!canPick && next.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing left to do on this order.</p>}
            <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>The customer gets an email at each step.</p>
          </div>

          <div className="card">
            <h2>Message the customer</h2>
            <div className="field">
              <label htmlFor="msg" className="sr-only">Message</label>
              <textarea id="msg" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Your item is delayed by a day, sorry!" />
            </div>
            <button className="btn" disabled={!message.trim() || action.busy}
              onClick={async () => { await send('note', { message }); setMessage('') }}>Send update</button>
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <h2>Customer</h2>
            <p style={{ margin: 0 }}>{order.customer.name}<br />
              <a href={`mailto:${order.customer.email}`}>{order.customer.email}</a>
              {order.customer.phone && <><br />{order.customer.phone}</>}
            </p>
          </div>
          <div className="card">
            <h2>{order.is_pickup ? 'Collection' : 'Delivery'}</h2>
            <p className="muted small">{order.shipping_name}</p>
            {!order.is_pickup && (
              <address style={{ fontStyle: 'normal' }}>
                {order.address.line1}<br />{order.address.line2 && <>{order.address.line2}<br /></>}
                {order.address.city}<br />{order.address.postcode}
              </address>
            )}
            {order.tracking_number && <p style={{ marginTop: 12, marginBottom: 0 }}>Tracking: <strong>{order.tracking_number}</strong></p>}
          </div>
          {!order.flagged && (
            <div className="card">
              <h2>Flag for attention</h2>
              <div className="field">
                <label htmlFor="flag" className="sr-only">Reason</label>
                <input id="flag" value={flagReason} onChange={(e) => setFlagReason(e.target.value)} placeholder="e.g. Address looks wrong" />
              </div>
              <button className="btn btn-sm" disabled={action.busy} onClick={() => send('flag', { flagged: true, reason: flagReason })}>
                <Icon name="flag" size={16} /> Flag order
              </button>
            </div>
          )}
          <div className="card">
            <h2>Timeline</h2>
            <ul className="timeline">
              {[...order.events].reverse().map((e, i) => (
                <li key={i}>
                  <div className="spread"><strong className="small">{statusLabel(e.status)}</strong><span className="small muted">{dateTime(e.created_at)}</span></div>
                  {e.note && <div className="small">{e.note}</div>}
                  {e.notify_customer && <div className="small muted">Customer notified</div>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  )
}

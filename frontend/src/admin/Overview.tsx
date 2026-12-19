import { Link, useNavigate } from 'react-router-dom'
import { dateTime, cedis, optionLabel } from '../api'
import { Empty, ErrorBox, Loading, OrderBadge } from '../components'
import { useApi } from '../hooks'
import type { Overview } from '../types'
import { useAdmin } from './AdminLayout'

export default function AdminOverview() {
  const { store, base } = useAdmin()
  const navigate = useNavigate()
  const { data, error, loading } = useApi<Overview>(`/admin/${store.id}/overview`)

  if (loading && !data) return <Loading />
  if (error || !data) return <ErrorBox error={error} />

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p className="muted" style={{ margin: 0 }}>What needs doing today at {store.name}.</p>
        </div>
        <Link to={`${base}/products/new`} className="btn btn-primary">Add product</Link>
      </div>

      <div className="stats">
        <div className={`stat ${data.to_fulfil ? 'attention' : ''}`}>
          <div className="label">Orders to fulfil</div>
          <div className="value">{data.to_fulfil}</div>
        </div>
        <div className={`stat ${data.flagged_orders.length ? 'attention' : ''}`}>
          <div className="label">Flagged orders</div>
          <div className="value">{data.flagged_orders.length}</div>
        </div>
        <div className={`stat ${data.open_tickets + data.open_returns ? 'attention' : ''}`}>
          <div className="label">Open questions & returns</div>
          <div className="value">{data.open_tickets + data.open_returns}</div>
        </div>
        <div className="stat">
          <div className="label">Sales today</div>
          <div className="value">{cedis(data.sales_today_pence)}</div>
        </div>
        <div className="stat">
          <div className="label">Sales, last 30 days</div>
          <div className="value">{cedis(data.sales_30d_pence)}</div>
          <div className="small muted">{data.orders_30d} orders</div>
        </div>
      </div>

      {data.flagged_orders.length > 0 && (
        <div className="card card-tight panel-attention" style={{ marginBottom: 20 }}>
          <div className="panel-head"><h2>Needs attention</h2></div>
          <div className="table-wrap">
            <table>
              <tbody>
                {data.flagged_orders.map((o) => (
                  <tr key={o.id} className="clickable" onClick={() => navigate(`${base}/orders/${o.number}`)}>
                    <td><Link to={`${base}/orders/${o.number}`}>#{o.number}</Link></td>
                    <td><span className="badge badge-warn">Flagged</span> {o.flag_reason}</td>
                    <td>{o.customer.name}</td>
                    <td className="num">{cedis(o.total_pence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid-2">
        <div className="card card-tight">
          <div className="panel-head">
            <h2>Orders to fulfil</h2>
            <Link to={`${base}/orders`} className="small">All orders</Link>
          </div>
          {data.pending_orders.length === 0 ? <Empty>You're all caught up.</Empty> : (
            <div className="table-wrap">
              <table>
                <tbody>
                  {data.pending_orders.map((o) => (
                    <tr key={o.id} className="clickable" onClick={() => navigate(`${base}/orders/${o.number}`)}>
                      <td><Link to={`${base}/orders/${o.number}`}>#{o.number}</Link><div className="small muted">{dateTime(o.created_at)}</div></td>
                      <td><OrderBadge status={o.status} /></td>
                      <td className="num">{cedis(o.total_pence)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card card-tight">
          <div className="panel-head">
            <h2>Low stock</h2>
            <Link to={`${base}/inventory`} className="small">Inventory</Link>
          </div>
          {data.low_stock.length === 0 ? <Empty>Stock levels look healthy.</Empty> : (
            <div className="table-wrap">
              <table>
                <tbody>
                  {data.low_stock.map((r) => (
                    <tr key={r.variant_id}>
                      <td>{r.product_title}<div className="small muted">{optionLabel(r.options) || r.sku}</div></td>
                      <td className="num">
                        <span className={`badge ${r.stock === 0 ? 'badge-error' : 'badge-warn'}`}>
                          {r.stock === 0 ? 'Out of stock' : `${r.stock} left`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

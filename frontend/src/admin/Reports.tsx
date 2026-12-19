import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cedis, LOCALE } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useApi } from '../hooks'
import type { Report } from '../types'
import { useAdmin } from './AdminLayout'

export default function Reports() {
  const { store, base } = useAdmin()
  const [days, setDays] = useState(30)
  const { data, error, loading } = useApi<Report>(`/admin/${store.id}/reports?days=${days}`)
  const max = Math.max(1, ...(data?.daily.map((d) => d.revenue_pence) ?? []))

  return (
    <>
      <div className="page-head">
        <h1>Reports</h1>
        <div>
          <label htmlFor="range" className="sr-only">Date range</label>
          <select id="range" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 12 months</option>
          </select>
        </div>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stats">
            <div className="stat"><div className="label">Revenue</div><div className="value">{cedis(data.revenue_pence)}</div></div>
            <div className="stat"><div className="label">Orders</div><div className="value">{data.orders}</div></div>
            <div className="stat"><div className="label">Average order</div><div className="value">{cedis(data.average_order_pence)}</div></div>
            <div className="stat"><div className="label">Refunds</div><div className="value">{cedis(data.refunds_pence)}</div></div>
            <div className="stat">
              <div className="label">Abandoned checkouts</div><div className="value">{data.abandoned_checkouts}</div>
              <div className="small muted">{cedis(data.abandoned_value_pence)} not paid</div>
            </div>
            <div className={`stat ${data.unresolved_orders ? 'attention' : ''}`}>
              <div className="label">Unresolved orders</div><div className="value">{data.unresolved_orders}</div>
              <div className="small muted">Flagged, or unshipped after 48h</div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <h2>Daily revenue</h2>
            {data.daily.length === 0 ? <Empty>No sales in this period.</Empty> : (
              <>
                <div className="bar-chart" role="img" aria-label={`Daily revenue over the last ${days} days`}>
                  {data.daily.map((d) => (
                    <div key={d.day} className="bar" style={{ height: `${(d.revenue_pence / max) * 100}%` }}
                      title={`${new Date(d.day).toLocaleDateString(LOCALE)}: ${cedis(d.revenue_pence)} from ${d.orders} order(s)`} />
                  ))}
                </div>
                <div className="spread small muted" style={{ marginTop: 6 }}>
                  <span>{new Date(data.daily[0].day).toLocaleDateString(LOCALE)}</span>
                  <span>{new Date(data.daily.at(-1)!.day).toLocaleDateString(LOCALE)}</span>
                </div>
              </>
            )}
          </div>

          <div className="card card-tight">
            <div className="panel-head"><h2>Best sellers</h2><Link to={`${base}/inventory?low_only=true`} className="small">Check stock to reorder</Link></div>
            {data.best_sellers.length === 0 ? <Empty>No sales yet.</Empty> : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Product</th><th className="num">Units sold</th><th className="num">Revenue</th></tr></thead>
                  <tbody>
                    {data.best_sellers.map((b) => (
                      <tr key={b.product_id}>
                        <td><Link to={`${base}/products/${b.product_id}`}>{b.title}</Link></td>
                        <td className="num">{b.units}</td>
                        <td className="num">{cedis(b.revenue_pence)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  )
}

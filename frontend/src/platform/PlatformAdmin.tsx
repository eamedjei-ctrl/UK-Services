import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { auth, BRAND, cedis, dateTime, LOCALE, statusLabel } from '../api'
import { Icon } from '../components'
import { Empty, ErrorBox, Loading } from '../components'
import { useApi } from '../hooks'
import type { Template } from '../types'

interface RankRow {
  rank: number; id: number; slug: string; name: string; template: Template; owner_email: string; created_at: string
  sales_pence: number; sales_all_time_pence: number; orders: number; products: number; customers: number
  bookings: number; commission_pence: number
}
interface PlatformOverview {
  days: number
  commission_percent: number
  totals: {
    stores: number; sellers: number; buyers: number; products: number; orders: number; sales_pence: number
    sales_all_time_pence: number; commission_pence: number; pending_bookings: number; open_questions: number
  }
  ranking: RankRow[]
}
interface Activity { kind: 'order' | 'booking' | 'question'; at: string; store: string; buyer: string; summary: string; status: string; amount_pence: number | null }
interface Seller { id: number; name: string; email: string; stores: number; is_superadmin: boolean; joined: string }

const KIND_LABEL: Record<Activity['kind'], string> = { order: 'Order', booking: 'Booking', question: 'Question' }
const KIND_TONE: Record<Activity['kind'], string> = { order: 'badge-success', booking: 'badge-teal', question: 'badge-warn' }
const TEMPLATE_LABEL: Record<Template, string> = { retail: 'Shop', cars: 'Cars', services: 'Services' }

export default function PlatformAdmin() {
  const navigate = useNavigate()
  const [days, setDays] = useState(30)
  const [tab, setTab] = useState<'ranking' | 'activity' | 'sellers'>('ranking')
  const [open, setOpen] = useState(false)
  const overview = useApi<PlatformOverview>(`/platform/overview?days=${days}`)
  const t = overview.data?.totals

  return (
    <div className="admin">
      <div className="mobile-topbar">
        <button aria-label="Open menu" onClick={() => setOpen(true)}><Icon name="menu" /></button>
        <strong>{BRAND} · Platform admin</strong>
      </div>
      {open && <button className="scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Platform admin">
        <div className="store-name"><strong>{BRAND}</strong><span className="small muted">Platform admin</span></div>
        <nav className="stack" style={{ gap: 2 }}>
          {([['ranking', 'Business ranking'], ['activity', 'Live activity'], ['sellers', 'Sellers']] as const).map(([k, label]) => (
            <button key={k} className={`nav-link link-btn ${tab === k ? 'active' : ''}`} style={{ textDecoration: 'none' }}
              aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); setOpen(false) }}>{label}</button>
          ))}
        </nav>
        <div className="sidebar-foot stack" style={{ gap: 8 }}>
          <Link to="/" className="small">View the marketplace</Link>
          <button className="link-btn small" style={{ textAlign: 'left' }} onClick={() => { auth.set(null); navigate('/') }}>Log out</button>
        </div>
      </aside>
      <main className="admin-main">
        <div className="page-head">
          <h1>{tab === 'ranking' ? 'Business ranking' : tab === 'activity' ? 'Live activity' : 'Sellers'}</h1>
          {tab === 'ranking' && (
            <div className="row" role="group" aria-label="Period">
              {[7, 30, 90, 365].map((d) => (
                <button key={d} className="chip" aria-pressed={days === d} onClick={() => setDays(d)}>{d === 365 ? '12 months' : `${d} days`}</button>
              ))}
            </div>
          )}
        </div>
        <ErrorBox error={overview.error} />
        {t && (
          <div className="stats">
            <div className="stat"><div className="label">Sales, last {days} days</div><div className="value">{cedis(t.sales_pence)}</div></div>
            <div className="stat"><div className="label">Your commission ({overview.data!.commission_percent}%)</div><div className="value">{cedis(t.commission_pence)}</div></div>
            <div className="stat"><div className="label">Orders, last {days} days</div><div className="value">{t.orders}</div></div>
            <div className="stat"><div className="label">Businesses</div><div className="value">{t.stores}</div></div>
            <div className="stat"><div className="label">Buyers</div><div className="value">{t.buyers}</div></div>
            <div className="stat"><div className="label">Live products</div><div className="value">{t.products}</div></div>
            <div className={`stat ${t.pending_bookings ? 'attention' : ''}`}><div className="label">Bookings awaiting sellers</div><div className="value">{t.pending_bookings}</div></div>
            <div className={`stat ${t.open_questions ? 'attention' : ''}`}><div className="label">Unanswered buyer questions</div><div className="value">{t.open_questions}</div></div>
          </div>
        )}
        {tab === 'ranking' && <Ranking data={overview.data} loading={overview.loading} />}
        {tab === 'activity' && <ActivityFeed />}
        {tab === 'sellers' && <Sellers />}
      </main>
    </div>
  )
}

function Ranking({ data, loading }: { data: PlatformOverview | null; loading: boolean }) {
  if (loading && !data) return <Loading />
  if (!data?.ranking.length) return <div className="card"><Empty>No businesses yet.</Empty></div>
  return (
    <div className="card card-tight">
      <div className="panel-head"><h2>Ranked by sales, last {data.days} days</h2></div>
      <div className="table-wrap rank-table">
        <table>
          <thead><tr><th>#</th><th>Business</th><th className="num">Sales</th><th className="num">Orders</th><th className="num">Commission</th>
            <th className="num">All-time sales</th><th className="num">Products</th><th className="num">Buyers</th><th className="num">Bookings</th></tr></thead>
          <tbody>
            {data.ranking.map((r) => (
              <tr key={r.id}>
                <td><span className={`rank ${r.rank === 1 && r.sales_pence > 0 ? 'rank-1' : ''}`}>{r.rank}</span></td>
                <td>
                  <a href={`/s/${r.slug}`} target="_blank" rel="noreferrer"><strong>{r.name}</strong></a>{' '}
                  <span className="badge">{TEMPLATE_LABEL[r.template]}</span>
                  <div className="small muted">{r.owner_email} · joined {new Date(r.created_at).toLocaleDateString(LOCALE)}</div>
                </td>
                <td className="num"><strong>{cedis(r.sales_pence)}</strong></td>
                <td className="num">{r.orders}</td>
                <td className="num">{cedis(r.commission_pence)}</td>
                <td className="num">{cedis(r.sales_all_time_pence)}</td>
                <td className="num">{r.products}</td>
                <td className="num">{r.customers}</td>
                <td className="num">{r.bookings}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ol className="rank-cards">
        {data.ranking.map((r) => (
          <li key={r.id}>
            <div className="spread" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <div className="row" style={{ gap: 10, flexWrap: 'nowrap', minWidth: 0 }}>
                <span className={`rank ${r.rank === 1 && r.sales_pence > 0 ? 'rank-1' : ''}`}>{r.rank}</span>
                <div style={{ minWidth: 0 }}>
                  <a href={`/s/${r.slug}`} target="_blank" rel="noreferrer"><strong>{r.name}</strong></a>
                  <div className="small muted">{TEMPLATE_LABEL[r.template]} · {r.owner_email}</div>
                </div>
              </div>
              <strong style={{ whiteSpace: 'nowrap' }}>{cedis(r.sales_pence)}</strong>
            </div>
            <dl className="rank-figures">
              <div><dt>Orders</dt><dd>{r.orders}</dd></div>
              <div><dt>Commission</dt><dd>{cedis(r.commission_pence)}</dd></div>
              <div><dt>All-time</dt><dd>{cedis(r.sales_all_time_pence)}</dd></div>
              <div><dt>Products</dt><dd>{r.products}</dd></div>
              <div><dt>Buyers</dt><dd>{r.customers}</dd></div>
              <div><dt>Bookings</dt><dd>{r.bookings}</dd></div>
            </dl>
          </li>
        ))}
      </ol>
      <p className="small muted" style={{ padding: '12px 16px', margin: 0 }}>
        Sales are what buyers paid each business. Sellers' own costs aren't recorded, so this isn't their profit. Commission is your platform fee on those sales.
      </p>
    </div>
  )
}

function ActivityFeed() {
  const { data, error, loading } = useApi<Activity[]>('/platform/activity?limit=60')
  if (loading && !data) return <Loading />
  return (
    <>
      <ErrorBox error={error} />
      {!data?.length ? <div className="card"><Empty>Nothing has happened yet.</Empty></div> : (
        <div className="card card-tight">
          <div className="panel-head"><h2>Between buyers and sellers, newest first</h2></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Type</th><th>Business</th><th>Buyer</th><th>What</th><th>Status</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {data.map((a, i) => (
                  <tr key={i}>
                    <td className="small">{dateTime(a.at)}</td>
                    <td><span className={`badge ${KIND_TONE[a.kind]}`}>{KIND_LABEL[a.kind]}</span></td>
                    <td>{a.store}</td>
                    <td>{a.buyer}</td>
                    <td>{a.summary}</td>
                    <td className="small">{statusLabel(a.status)}</td>
                    <td className="num">{a.amount_pence != null ? cedis(a.amount_pence) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}

function Sellers() {
  const { data, error, loading } = useApi<Seller[]>('/platform/sellers')
  if (loading && !data) return <Loading />
  return (
    <>
      <ErrorBox error={error} />
      <div className="card card-tight">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th className="num">Businesses</th><th>Joined</th></tr></thead>
            <tbody>
              {data?.map((s) => (
                <tr key={s.id}>
                  <td>{s.name} {s.is_superadmin && <span className="badge badge-teal">Platform admin</span>}</td>
                  <td><a href={`mailto:${s.email}`}>{s.email}</a></td>
                  <td className="num">{s.stores}</td>
                  <td className="small">{new Date(s.joined).toLocaleDateString(LOCALE)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { auth } from '../api'
import { ErrorBox, Icon, Loading } from '../components'
import { useApi } from '../hooks'
import type { Overview, Store } from '../types'

export interface AdminContext {
  store: Store
  base: string
  refreshCounts: () => void
  setStore: (s: Store) => void
}

export const useAdmin = () => useOutletContext<AdminContext>()

export default function AdminLayout() {
  const { storeId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const storeQ = useApi<Store>(`/stores/${storeId}`)
  const counts = useApi<Overview>(`/admin/${storeId}/overview`)

  useEffect(() => setOpen(false), [location.pathname])

  if (storeQ.error) return <div className="container" style={{ padding: 40 }}><ErrorBox error={storeQ.error} /><Link to="/stores">Back to your stores</Link></div>
  if (!storeQ.data) return <div className="container" style={{ padding: 40 }}><Loading /></div>

  const base = `/admin/${storeId}`
  const c = counts.data
  const nav: [string, string, number?][] = [
    ['', 'Overview'],
    ['orders', 'Orders', c ? c.to_fulfil + c.flagged_orders.length : undefined],
    ['products', 'Products'],
    ['inventory', 'Inventory', c?.low_stock.length],
    ...(storeQ.data.bookings_enabled ? [['bookings', 'Bookings', c?.pending_bookings] as [string, string, number?]] : []),
    ['customers', 'Customers'],
    ['promotions', 'Promotions'],
    ['support', 'Returns & support', c ? c.open_tickets + c.open_returns : undefined],
    ['reports', 'Reports'],
    ['settings', 'Settings'],
  ]

  const ctx: AdminContext = { store: storeQ.data, base, refreshCounts: counts.reload, setStore: storeQ.setData }

  return (
    <div className="admin">
      <div className="mobile-topbar">
        <button aria-label="Open menu" onClick={() => setOpen(true)}><Icon name="menu" /></button>
        <strong>{storeQ.data.name}</strong>
      </div>
      {open && <button className="scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Store admin">
        <div className="store-name">
          <strong>{storeQ.data.name}</strong>
          <a href={`/s/${storeQ.data.slug}`} target="_blank" rel="noreferrer">View shop ↗</a>
        </div>
        <nav className="stack" style={{ gap: 2 }}>
          {nav.map(([path, label, count]) => (
            <NavLink key={label} to={path ? `${base}/${path}` : base} end={!path}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <span>{label}</span>
              {!!count && <span className="nav-count" aria-label={`${count} need attention`}>{count}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot stack" style={{ gap: 8 }}>
          <Link to="/stores" className="small">Switch store</Link>
          <button className="link-btn small" style={{ textAlign: 'left' }}
            onClick={() => { auth.set(null); navigate('/') }}>Log out</button>
        </div>
      </aside>
      <main className="admin-main">
        <Outlet context={ctx} />
      </main>
    </div>
  )
}

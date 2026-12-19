import { useState } from 'react'
import { cedis, LOCALE } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useApi } from '../hooks'
import type { Customer } from '../types'
import { useAdmin } from './AdminLayout'

type Row = Customer & { orders: number; spent_pence: number }

export default function Customers() {
  const { store } = useAdmin()
  const [q, setQ] = useState('')
  const { data, error, loading } = useApi<Row[]>(`/admin/${store.id}/customers?q=${encodeURIComponent(q)}`)
  return (
    <>
      <div className="page-head"><h1>Customers</h1></div>
      <input type="search" aria-label="Search customers" placeholder="Search by name or email" style={{ maxWidth: 320, marginBottom: 14 }} value={q} onChange={(e) => setQ(e.target.value)} />
      <ErrorBox error={error} />
      <div className="card card-tight">
        {loading && !data ? <div style={{ padding: 16 }}><Loading /></div> : !data?.length ? <Empty>Customers appear here after their first order.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th className="num">Orders</th><th className="num">Spent</th><th>Since</th></tr></thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td><a href={`mailto:${c.email}`}>{c.email}</a></td>
                    <td>{c.phone || '—'}</td>
                    <td className="num">{c.orders}</td>
                    <td className="num">{cedis(c.spent_pence)}</td>
                    <td className="small">{new Date(c.created_at).toLocaleDateString(LOCALE)}</td>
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

import { useState, type FormEvent } from 'react'
import { api, cedis, toPence } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useAction, useApi } from '../hooks'
import type { Promotion } from '../types'
import { useAdmin } from './AdminLayout'

export default function Promotions() {
  const { store } = useAdmin()
  const { data, error, loading, reload } = useApi<Promotion[]>(`/admin/${store.id}/promotions`)
  const action = useAction()
  const [form, setForm] = useState({ code: '', type: 'percent', value: '', min: '' })

  const create = (e: FormEvent) => {
    e.preventDefault()
    action.run(async () => {
      await api(`/admin/${store.id}/promotions`, {
        body: {
          code: form.code.toUpperCase(),
          percent_off: form.type === 'percent' ? Number(form.value) : 0,
          amount_off_pence: form.type === 'amount' ? toPence(form.value) : 0,
          min_subtotal_pence: form.min ? toPence(form.min) : 0,
        },
      })
      setForm({ code: '', type: 'percent', value: '', min: '' })
      reload()
    })
  }
  const toggle = (p: Promotion) =>
    action.run(async () => { await api(`/admin/${store.id}/promotions/${p.id}`, { method: 'PUT', body: { ...p, active: !p.active } }); reload() })

  return (
    <>
      <div className="page-head"><h1>Promotions</h1></div>
      <ErrorBox error={error || action.error} />
      <form className="card" onSubmit={create} style={{ marginBottom: 20 }}>
        <h2>New discount code</h2>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ minWidth: 180 }}>
            <label htmlFor="code">Code</label>
            <input id="code" required pattern="[A-Za-z0-9_\-]{3,40}" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="WELCOME10" />
          </div>
          <div style={{ minWidth: 160 }}>
            <label htmlFor="type">Type</label>
            <select id="type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="percent">% off</option><option value="amount">GH₵ off</option>
            </select>
          </div>
          <div style={{ width: 120 }}>
            <label htmlFor="value">{form.type === 'percent' ? 'Percent' : 'Amount (GH₵)'}</label>
            <input id="value" required inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          </div>
          <div style={{ width: 160 }}>
            <label htmlFor="min">Minimum spend (GH₵)</label>
            <input id="min" inputMode="decimal" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} placeholder="Optional" />
          </div>
          <button className="btn btn-primary" disabled={action.busy}>Create</button>
        </div>
      </form>
      <div className="card card-tight">
        {loading && !data ? <div style={{ padding: 16 }}><Loading /></div> : !data?.length ? <Empty>No discount codes yet.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Code</th><th>Discount</th><th>Minimum spend</th><th className="num">Times used</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.code}</strong></td>
                    <td>{p.percent_off ? `${p.percent_off}% off` : `${cedis(p.amount_off_pence)} off`}</td>
                    <td>{p.min_subtotal_pence ? cedis(p.min_subtotal_pence) : '—'}</td>
                    <td className="num">{p.uses}</td>
                    <td><span className={`badge ${p.active ? 'badge-success' : ''}`}>{p.active ? 'Active' : 'Paused'}</span></td>
                    <td className="num"><button className="btn btn-sm" onClick={() => toggle(p)}>{p.active ? 'Pause' : 'Activate'}</button></td>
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

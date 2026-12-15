import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, optionLabel } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useAction, useApi } from '../hooks'
import type { InventoryRow } from '../types'
import { useAdmin } from './AdminLayout'

export default function Inventory() {
  const { store, base, refreshCounts } = useAdmin()
  const [lowOnly, setLowOnly] = useState(false)
  const [q, setQ] = useState('')
  const { data, setData, error, loading } = useApi<InventoryRow[]>(`/admin/${store.id}/inventory?low_only=${lowOnly}&q=${encodeURIComponent(q)}`)
  const action = useAction()
  const [edits, setEdits] = useState<Record<number, string>>({})

  const save = (row: InventoryRow) =>
    action.run(async () => {
      const updated = await api<InventoryRow>(`/admin/${store.id}/inventory/${row.variant_id}`, { method: 'PATCH', body: { stock: Number(edits[row.variant_id]) } })
      setData(data!.map((r) => (r.variant_id === row.variant_id ? updated : r)))
      setEdits(({ [row.variant_id]: _, ...rest }) => rest)
      refreshCounts()
    })

  return (
    <>
      <div className="page-head"><h1>Inventory</h1></div>
      <div className="tabs" role="tablist">
        <button role="tab" className="tab" aria-selected={!lowOnly} onClick={() => setLowOnly(false)}>All stock</button>
        <button role="tab" className="tab" aria-selected={lowOnly} onClick={() => setLowOnly(true)}>Low & out of stock</button>
      </div>
      <input type="search" aria-label="Search by product or SKU" placeholder="Search by product or SKU" style={{ maxWidth: 320, marginBottom: 14 }} value={q} onChange={(e) => setQ(e.target.value)} />
      <ErrorBox error={error || action.error} />
      <div className="card card-tight">
        {loading && !data ? <div style={{ padding: 16 }}><Loading /></div> : !data?.length ? <Empty>{lowOnly ? 'Nothing is running low.' : 'No stock to show.'}</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th>SKU</th><th>Status</th><th className="num">In stock</th><th /></tr></thead>
              <tbody>
                {data.map((r) => {
                  const editing = edits[r.variant_id] !== undefined
                  return (
                    <tr key={r.variant_id}>
                      <td><Link to={`${base}/products/${r.product_id}`}>{r.product_title}</Link><div className="small muted">{optionLabel(r.options)}</div></td>
                      <td className="small">{r.sku}</td>
                      <td>
                        {r.stock === 0 ? <span className="badge badge-error">Out of stock</span>
                          : r.low ? <span className="badge badge-warn">Low (alert at {r.low_stock_threshold})</span>
                          : <span className="badge badge-success">In stock</span>}
                      </td>
                      <td className="num">
                        <input type="number" min={0} aria-label={`Stock for ${r.product_title} ${optionLabel(r.options)}`} style={{ width: 90, textAlign: 'right' }}
                          value={editing ? edits[r.variant_id] : r.stock}
                          onChange={(e) => setEdits({ ...edits, [r.variant_id]: e.target.value })} />
                      </td>
                      <td className="num">
                        {editing && <button className="btn btn-sm btn-primary" disabled={action.busy} onClick={() => save(r)}>Save</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

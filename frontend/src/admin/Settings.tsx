import { useState, type FormEvent } from 'react'
import { api, cedis, toPence } from '../api'
import { ErrorBox } from '../components'
import { useAction, useApi } from '../hooks'
import type { ShippingRate, Store } from '../types'
import { useAdmin } from './AdminLayout'

export default function Settings() {
  const { store, setStore } = useAdmin()
  const action = useAction()
  const [saved, setSaved] = useState(false)
  const [form, setForm] = useState({
    name: store.name, tagline: store.tagline, contact_email: store.contact_email,
    delivery_info: store.delivery_info, returns_policy: store.returns_policy, returns_window_days: store.returns_window_days,
    bookings_enabled: store.bookings_enabled,
    whatsapp: store.whatsapp,
  })
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: k === 'returns_window_days' ? Number(e.target.value) : e.target.value })

  const save = (e: FormEvent) => {
    e.preventDefault()
    action.run(async () => {
      setStore(await api<Store>(`/admin/${store.id}/settings`, { method: 'PUT', body: form }))
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    })
  }

  return (
    <>
      <div className="page-head"><h1>Settings</h1></div>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form className="card" onSubmit={save}>
          <h2>Store details</h2>
          <ErrorBox error={action.error} />
          {saved && <div className="alert alert-success" role="status">Saved.</div>}
          <div className="field"><label htmlFor="n">Store name</label><input id="n" required value={form.name} onChange={set('name')} /></div>
          <div className="field"><label htmlFor="t">Tagline</label><input id="t" value={form.tagline} onChange={set('tagline')} /><div className="hint">Shown on your shop's homepage.</div></div>
          <div className="field"><label htmlFor="ce">Customer contact email</label><input id="ce" type="email" value={form.contact_email} onChange={set('contact_email')} /></div>
          <div className="field"><label htmlFor="wa">WhatsApp number</label><input id="wa" type="tel" inputMode="tel" placeholder="e.g. 024 123 4567" pattern="[0-9+ ]*" value={form.whatsapp} onChange={set('whatsapp')} style={{ maxWidth: 240 }} /><div className="hint">Buyers see a "Chat on WhatsApp" button on your products. Leave empty to hide it.</div></div>
          <div className="field"><label htmlFor="di">Delivery information</label><textarea id="di" value={form.delivery_info} onChange={set('delivery_info')} /><div className="hint">Shown on every product page and at checkout.</div></div>
          <div className="field"><label htmlFor="rp">Returns policy</label><textarea id="rp" value={form.returns_policy} onChange={set('returns_policy')} /></div>
          <div className="field"><label htmlFor="rw">Returns window (days after delivery)</label><input id="rw" type="number" min={0} max={365} value={form.returns_window_days} onChange={set('returns_window_days')} style={{ maxWidth: 140 }} /></div>
          <div className="field">
            <label className="check"><input type="checkbox" checked={form.bookings_enabled} onChange={(e) => setForm({ ...form, bookings_enabled: e.target.checked })} /> Take bookings</label>
            <div className="hint">Customers can ask for an appointment from any product page. You confirm or decline each one under Bookings.</div>
          </div>
          <button className="btn btn-primary" disabled={action.busy}>Save settings</button>
          <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>Only the store owner can change settings.</p>
        </form>
        <Shipping storeId={store.id} />
      </div>
    </>
  )
}

function Shipping({ storeId }: { storeId: number }) {
  const { data, error, reload } = useApi<ShippingRate[]>(`/admin/${storeId}/shipping`)
  const action = useAction()
  const blank = { name: '', price: '', free_over: '', min_days: 2, max_days: 4, is_pickup: false }
  const [form, setForm] = useState(blank)

  const add = (e: FormEvent) => {
    e.preventDefault()
    action.run(async () => {
      await api(`/admin/${storeId}/shipping`, {
        body: { name: form.name, price_pence: form.price ? toPence(form.price) : 0, free_over_pence: form.free_over ? toPence(form.free_over) : null,
          min_days: form.min_days, max_days: form.max_days, is_pickup: form.is_pickup },
      })
      setForm(blank)
      reload()
    })
  }
  const remove = (r: ShippingRate) =>
    window.confirm(`Remove "${r.name}"?`) && action.run(async () => { await api(`/admin/${storeId}/shipping/${r.id}`, { method: 'DELETE' }); reload() })

  return (
    <div className="card">
      <h2>Delivery & collection</h2>
      <ErrorBox error={error || action.error} />
      <ul className="timeline" style={{ marginBottom: 16 }}>
        {data?.map((r) => (
          <li key={r.id} className="spread">
            <div>
              <strong>{r.name}</strong> {r.is_pickup && <span className="badge">Collection</span>}
              <div className="small muted">
                {r.price_pence ? cedis(r.price_pence) : 'Free'}
                {r.free_over_pence != null && ` · free over ${cedis(r.free_over_pence)}`}
                {` · ${r.min_days === r.max_days ? r.min_days : `${r.min_days}–${r.max_days}`} working day(s)`}
              </div>
            </div>
            <button className="btn btn-sm btn-danger" onClick={() => remove(r)}>Remove</button>
          </li>
        ))}
      </ul>
      <form onSubmit={add}>
        <h3>Add an option</h3>
        <div className="field"><label htmlFor="sn">Name</label><input id="sn" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Accra same-day delivery" /></div>
        <div className="row">
          <div style={{ flex: 1 }}><label htmlFor="sp">Price (GH₵)</label><input id="sp" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0.00" /></div>
          <div style={{ flex: 1 }}><label htmlFor="sf">Free over (GH₵)</label><input id="sf" inputMode="decimal" value={form.free_over} onChange={(e) => setForm({ ...form, free_over: e.target.value })} placeholder="Optional" /></div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <div style={{ flex: 1 }}><label htmlFor="smin">Min. days</label><input id="smin" type="number" min={0} value={form.min_days} onChange={(e) => setForm({ ...form, min_days: Number(e.target.value) })} /></div>
          <div style={{ flex: 1 }}><label htmlFor="smax">Max. days</label><input id="smax" type="number" min={0} value={form.max_days} onChange={(e) => setForm({ ...form, max_days: Number(e.target.value) })} /></div>
        </div>
        <label className="check" style={{ margin: '14px 0' }}>
          <input type="checkbox" checked={form.is_pickup} onChange={(e) => setForm({ ...form, is_pickup: e.target.checked })} />
          Customer collects (no address needed)
        </label>
        <button className="btn btn-primary" disabled={action.busy}>Add option</button>
      </form>
    </div>
  )
}

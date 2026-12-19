import { Fragment, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, cart, cedis, LOCALE, optionLabel, whatsappLink } from '../api'
import { ErrorBox, Loading } from '../components'
import { useAction, useApi } from '../hooks'
import type { Product, ShippingRate } from '../types'
import { useShop } from './ShopLayout'

/** "Arrives Thu 18 Dec – Mon 22 Dec", counting working days only. */
export function deliveryEstimate(rate: ShippingRate) {
  const addWorkingDays = (n: number) => {
    const d = new Date()
    while (n > 0) {
      d.setDate(d.getDate() + 1)
      if (d.getDay() !== 0 && d.getDay() !== 6) n--
    }
    return d.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })
  }
  const from = addWorkingDays(rate.min_days)
  const to = addWorkingDays(rate.max_days)
  const when = from === to ? from : `${from} – ${to}`
  return rate.is_pickup ? `Ready from ${from}` : `Arrives ${when}`
}

export default function ProductPage() {
  const { slug, base, store, shipping_rates, categories } = useShop()
  const { productSlug } = useParams()
  const [params] = useSearchParams()
  const preview = params.get('preview') === '1'
  const navigate = useNavigate()
  const { data: p, error, loading } = useApi<Product>(`/shop/${slug}/products/${productSlug}${preview ? '?preview=true' : ''}`)
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [qty, setQty] = useState(1)
  const [photo, setPhoto] = useState(0)
  const [added, setAdded] = useState(false)

  const variant = useMemo(() => {
    if (!p) return undefined
    if (!p.option_names.length) return p.variants[0]
    return p.variants.find((v) => p.option_names.every((n) => v.options[n] === chosen[n]))
  }, [p, chosen])

  if (loading && !p) return <Loading />
  if (error || !p) return <ErrorBox error={error} />

  const cat = categories.find((c) => c.id === p.category_id)
  const prices = p.variants.map((v) => v.price_pence)
  const shownPrice = variant?.price_pence ?? Math.min(...prices)
  const compare = variant ? variant.compare_at_pence : null
  const missing = p.option_names.filter((n) => !chosen[n])
  const inStock = (variant?.stock ?? 0) > 0
  const isService = store.template === 'services'

  /** Is this option value available with the other choices made so far? */
  const available = (name: string, value: string) =>
    p.variants.some((v) => v.options[name] === value && v.stock > 0 &&
      p.option_names.every((n) => n === name || !chosen[n] || v.options[n] === chosen[n]))

  const add = (goToCart: boolean) => {
    if (!variant) return
    cart.add(slug, variant.id!, qty)
    if (goToCart) navigate(`${base}/cart`)
    else { setAdded(true); setTimeout(() => setAdded(false), 3000) }
  }

  return (
    <>
      {preview && p.status !== 'active' && <div className="alert alert-warn">Preview. This product is a <strong>{p.status}</strong> and customers can't see it yet.</div>}
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 12 }}>
        <Link to={base}>Home</Link>{cat && <> › <Link to={`${base}/c/${cat.slug}`}>{cat.name}</Link></>} › {p.title}
      </nav>
      <div className="pdp">
        <div className="gallery">
          <div className="img">{p.images[photo] ? <img src={p.images[photo]} alt={p.title} /> : <span>No photo yet</span>}</div>
          {p.images.length > 1 && (
            <div className="thumbs">
              {p.images.map((src, i) => (
                <button key={i} aria-pressed={i === photo} aria-label={`Photo ${i + 1}`} onClick={() => setPhoto(i)}><img src={src} alt="" /></button>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <div>
            <h1>{p.title}</h1>
            <div style={{ fontSize: '1.375rem' }}>
              <span className="price" style={compare ? { color: 'var(--error)' } : undefined}>
                {!variant && prices.some((x) => x !== prices[0]) && 'From '}{cedis(shownPrice)}
              </span>
              {compare && <span className="was">{cedis(compare)}</span>}
            </div>
          </div>

          {p.option_names.map((name) => (
            <fieldset key={name} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 600, marginBottom: 8 }}>{name}{chosen[name] && <span className="muted">: {chosen[name]}</span>}</legend>
              {[...new Set(p.variants.map((v) => v.options[name]))].map((value) => (
                <button key={value} className="chip" style={{ minHeight: 44, minWidth: 52, justifyContent: 'center' }}
                  aria-pressed={chosen[name] === value} disabled={!available(name, value)}
                  onClick={() => setChosen({ ...chosen, [name]: value })}>{value}</button>
              ))}
            </fieldset>
          ))}

          {!isService && <div>
            {variant ? (
              inStock
                ? <span className={`badge ${variant.stock <= variant.low_stock_threshold ? 'badge-warn' : 'badge-success'}`}>
                    {variant.stock <= variant.low_stock_threshold ? `Only ${variant.stock} left` : 'In stock'}
                  </span>
                : <span className="badge badge-error">Sold out</span>
            ) : <span className="small muted">Choose {missing.join(' and ').toLowerCase()} to see availability.</span>}
          </div>}

          {!isService && <><div className="row">
            <div className="qty">
              <button aria-label="Decrease quantity" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
              <input aria-label="Quantity" inputMode="numeric" value={qty} onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))} />
              <button aria-label="Increase quantity" onClick={() => setQty(Math.min(variant?.stock || 99, qty + 1))}>+</button>
            </div>
            <button className="btn btn-primary" style={{ flex: 1 }} disabled={!variant || !inStock || qty > (variant?.stock ?? 0)} onClick={() => add(false)}>
              {!variant ? `Choose ${missing[0]?.toLowerCase() ?? 'an option'}` : !inStock ? 'Sold out' : 'Add to basket'}
            </button>
          </div>
          {variant && inStock && <button className="btn btn-block" onClick={() => add(true)}>Buy now</button>}
          {added && <div className="alert alert-success" role="status">Added to your basket. <Link to={`${base}/cart`}>View basket</Link></div>}</>}

          {store.whatsapp && (
            <a className="btn btn-block btn-whatsapp" target="_blank" rel="noreferrer"
              href={whatsappLink(store.whatsapp, `Hello ${store.name}, I'm interested in "${p.title}"${variant && p.option_names.length ? ` (${optionLabel(variant.options)})` : ''}: ${window.location.href}`)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.6 11.6 0 0 0 4.5 3.9c1.7.7 2.3.8 3.2.7a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z"/></svg>
              Chat on WhatsApp
            </a>
          )}

          {store.bookings_enabled && p.status === 'active' && <BookingForm productId={p.id!} title={p.title} choice={variant && p.option_names.length ? optionLabel(variant.options) : ''} />}

          <ul className="info-list">
            {isService && store.delivery_info && <li><strong>Where</strong><div className="small muted">{store.delivery_info}</div></li>}
            {!isService && shipping_rates.map((r) => (
              <li key={r.id} className="spread">
                <span><strong>{r.name}</strong><br /><span className="small muted">{deliveryEstimate(r)}</span></span>
                <span className="small">{r.price_pence === 0 ? 'Free' : cedis(r.price_pence)}{r.free_over_pence != null && <><br /><span className="muted">Free over {cedis(r.free_over_pence)}</span></>}</span>
              </li>
            ))}
            {!isService && <li><strong>Returns</strong><div className="small muted">{store.returns_policy}</div></li>}
          </ul>

          {p.description && <div><h2>Description</h2><p style={{ whiteSpace: 'pre-wrap' }}>{p.description}</p></div>}
          {Object.keys(p.attributes).length > 0 && (
            <div>
              <h2>Details</h2>
              <dl className="specs">
                {Object.entries(p.attributes).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}
              </dl>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function BookingForm({ productId, title, choice }: { productId: number; title: string; choice: string }) {
  const { slug } = useShop()
  const action = useAction()
  const [sent, setSent] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', phone: '', date: '', time: '', notes: '' })
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value })
  const today = new Date().toISOString().slice(0, 10)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    action.run(async () => {
      await api(`/shop/${slug}/bookings`, { body: {
        product_id: productId, name: form.name, email: form.email, phone: form.phone,
        notes: [choice && `Option: ${choice}`, form.notes].filter(Boolean).join('\n'),
        starts_at: new Date(`${form.date}T${form.time}`).toISOString(),
      } })
      setSent(true)
    })
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Book an appointment</h2>
      {sent ? <div className="alert alert-success" role="status">Thanks, we've got your request for {title}. We'll email you to confirm.</div> : <>
        <ErrorBox error={action.error} />
        <div className="row">
          <div style={{ flex: 1, minWidth: 140 }}><label htmlFor="bd">Date</label><input id="bd" type="date" required min={today} value={form.date} onChange={set('date')} /></div>
          <div style={{ flex: 1, minWidth: 120 }}><label htmlFor="bt">Time</label><input id="bt" type="time" required value={form.time} onChange={set('time')} /></div>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <div style={{ flex: 1, minWidth: 200 }}><label htmlFor="bnm">Name</label><input id="bnm" required autoComplete="name" value={form.name} onChange={set('name')} /></div>
          <div style={{ flex: 1, minWidth: 200 }}><label htmlFor="bem">Email</label><input id="bem" type="email" required autoComplete="email" value={form.email} onChange={set('email')} /></div>
        </div>
        <div className="field" style={{ marginTop: 14 }}><label htmlFor="bph">Phone <span className="muted">(optional)</span></label><input id="bph" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} /></div>
        <div className="field"><label htmlFor="bno">Anything we should know? <span className="muted">(optional)</span></label><textarea id="bno" value={form.notes} onChange={set('notes')} /></div>
        <button className="btn btn-primary" disabled={action.busy}>Request booking</button>
      </>}
    </form>
  )
}

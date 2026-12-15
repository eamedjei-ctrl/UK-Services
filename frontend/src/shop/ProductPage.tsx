import { Fragment, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { cart, gbp } from '../api'
import { ErrorBox, Loading } from '../components'
import { useApi } from '../hooks'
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
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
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
                {!variant && prices.some((x) => x !== prices[0]) && 'From '}{gbp(shownPrice)}
              </span>
              {compare && <span className="was">{gbp(compare)}</span>}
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

          <div>
            {variant ? (
              inStock
                ? <span className={`badge ${variant.stock <= variant.low_stock_threshold ? 'badge-warn' : 'badge-success'}`}>
                    {variant.stock <= variant.low_stock_threshold ? `Only ${variant.stock} left` : 'In stock'}
                  </span>
                : <span className="badge badge-error">Sold out</span>
            ) : <span className="small muted">Choose {missing.join(' and ').toLowerCase()} to see availability.</span>}
          </div>

          <div className="row">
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
          {added && <div className="alert alert-success" role="status">Added to your basket. <Link to={`${base}/cart`}>View basket</Link></div>}

          <ul className="info-list">
            {shipping_rates.map((r) => (
              <li key={r.id} className="spread">
                <span><strong>{r.name}</strong><br /><span className="small muted">{deliveryEstimate(r)}</span></span>
                <span className="small">{r.price_pence === 0 ? 'Free' : gbp(r.price_pence)}{r.free_over_pence != null && <><br /><span className="muted">Free over {gbp(r.free_over_pence)}</span></>}</span>
              </li>
            ))}
            <li><strong>Returns</strong><div className="small muted">{store.returns_policy}</div></li>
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

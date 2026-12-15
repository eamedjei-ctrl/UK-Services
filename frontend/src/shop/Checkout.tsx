import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, cart, gbp, optionLabel, shopperAuth } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useAction } from '../hooks'
import type { Quote } from '../types'
import { deliveryEstimate } from './ProductPage'
import { useShop } from './ShopLayout'
import { useShopper } from './Account'

/** Price the basket on the server so totals, stock and discounts are always current. */
function useQuote(slug: string, shippingRateId: number | null, promo: string) {
  const [quote, setQuote] = useState<Quote | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const update = () => setVersion((v) => v + 1)
    window.addEventListener('cart', update)
    return () => window.removeEventListener('cart', update)
  }, [])
  useEffect(() => {
    const items = cart.get(slug)
    if (!items.length) return setQuote({ lines: [], subtotal_pence: 0, discount_pence: 0, shipping_pence: 0, total_pence: 0, promo_valid: null, problems: [] })
    api<Quote>(`/shop/${slug}/quote`, { body: { items, shipping_rate_id: shippingRateId, promo_code: promo } }).then(setQuote).catch(() => setQuote(null))
  }, [slug, shippingRateId, promo, version])
  return quote
}

function Summary({ quote, showShipping }: { quote: Quote; showShipping: boolean }) {
  return (
    <>
      <div className="summary-line"><span>Subtotal</span><span>{gbp(quote.subtotal_pence)}</span></div>
      {quote.discount_pence > 0 && <div className="summary-line" style={{ color: 'var(--success)' }}><span>Discount</span><span>−{gbp(quote.discount_pence)}</span></div>}
      {showShipping && <div className="summary-line"><span>Delivery</span><span>{quote.shipping_pence ? gbp(quote.shipping_pence) : 'Free'}</span></div>}
      <div className="summary-line summary-total"><span>{showShipping ? 'Total' : 'Total before delivery'}</span><span>{gbp(quote.total_pence)}</span></div>
    </>
  )
}

export function Cart() {
  const { slug, base, shipping_rates } = useShop()
  const quote = useQuote(slug, null, '')
  const setQty = (variant_id: number, quantity: number) =>
    cart.set(slug, cart.get(slug).map((l) => (l.variant_id === variant_id ? { ...l, quantity } : l)))
  const cheapest = shipping_rates.filter((r) => !r.is_pickup).sort((a, b) => a.price_pence - b.price_pence)[0]
  const freeOver = shipping_rates.find((r) => r.free_over_pence != null)?.free_over_pence

  if (!quote) return <Loading />
  if (!quote.lines.length) return <div className="card"><Empty><h1>Your basket is empty</h1><Link to={`${base}/shop`} className="btn btn-primary">Start shopping</Link></Empty></div>

  return (
    <>
      <h1>Your basket</h1>
      {quote.problems.map((p) => <div key={p} className="alert alert-warn">{p}</div>)}
      <div className="checkout">
        <div className="card card-tight">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Item</th><th>Quantity</th><th className="num">Price</th></tr></thead>
              <tbody>
                {quote.lines.map((l) => (
                  <tr key={l.variant_id}>
                    <td>
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        <div style={{ width: 56, height: 70, borderRadius: 6, overflow: 'hidden', background: '#e9eef5', flexShrink: 0 }}>{l.image && <img src={l.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</div>
                        <div><Link to={`${base}/p/${l.product_slug}`}>{l.title}</Link><div className="small muted">{optionLabel(l.options)}</div></div>
                      </div>
                    </td>
                    <td>
                      <div className="qty">
                        <button aria-label={`Decrease ${l.title}`} onClick={() => setQty(l.variant_id, l.quantity - 1)}>−</button>
                        <input aria-label={`${l.title} quantity`} value={l.quantity} readOnly />
                        <button aria-label={`Increase ${l.title}`} disabled={l.quantity >= l.available} onClick={() => setQty(l.variant_id, l.quantity + 1)}>+</button>
                      </div>
                      <div><button className="link-btn small" onClick={() => setQty(l.variant_id, 0)}>Remove</button></div>
                    </td>
                    <td className="num">{gbp(l.unit_price_pence * l.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <Summary quote={quote} showShipping={false} />
          <p className="small muted" style={{ marginTop: 12 }}>
            {cheapest && `Delivery from ${cheapest.price_pence ? gbp(cheapest.price_pence) : 'free'}. `}
            {freeOver != null && (quote.subtotal_pence >= freeOver ? 'You qualify for free delivery.' : `Spend ${gbp(freeOver - quote.subtotal_pence)} more for free delivery.`)}
          </p>
          <Link to={`${base}/checkout`} className={`btn btn-primary btn-block ${quote.problems.length ? 'disabled' : ''}`} aria-disabled={quote.problems.length > 0}
            onClick={(e) => quote.problems.length && e.preventDefault()}>Checkout</Link>
        </div>
      </div>
    </>
  )
}

export function Checkout() {
  const { slug, base, shipping_rates, store } = useShop()
  const navigate = useNavigate()
  const [rateId, setRateId] = useState<number | null>(shipping_rates[0]?.id ?? null)
  const [promoInput, setPromoInput] = useState('')
  const [promo, setPromo] = useState('')
  const quote = useQuote(slug, rateId, promo)
  const action = useAction()
  const [form, setForm] = useState({ email: '', name: '', phone: '', line1: '', line2: '', city: '', postcode: '' })
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })
  const rate = shipping_rates.find((r) => r.id === rateId)
  const { shopper } = useShopper(slug)
  const [saveAddress, setSaveAddress] = useState(true)
  const [prefilled, setPrefilled] = useState(false)
  // Signed-in shoppers: fill in what we already know.
  useEffect(() => {
    if (!shopper || prefilled) return
    const a = shopper.addresses[0]
    setForm((f) => ({ ...f, email: shopper.email, name: shopper.name, phone: shopper.phone,
      ...(a ? { line1: a.line1, line2: a.line2, city: a.city, postcode: a.postcode } : {}) }))
    setPrefilled(true)
  }, [shopper, prefilled])

  if (!quote) return <Loading />
  if (!quote.lines.length) return <div className="card"><Empty>Your basket is empty. <Link to={`${base}/shop`}>Continue shopping</Link></Empty></div>

  const submit = (e: FormEvent) => {
    e.preventDefault()
    action.run(async () => {
      const res = await api<{ order_number: number; checkout_url: string | null }>(`/shop/${slug}/checkout`, {
        body: {
          items: cart.get(slug), shipping_rate_id: rateId, promo_code: promo, save_address: !!shopper && saveAddress,
          email: form.email, name: form.name, phone: form.phone,
          address: rate?.is_pickup ? null : { line1: form.line1, line2: form.line2, city: form.city, postcode: form.postcode },
        },
        token: shopperAuth.get(slug),
      })
      cart.set(slug, [])
      if (res.checkout_url) window.location.href = res.checkout_url // Stripe's secure payment page
      else navigate(`${base}/order/${res.order_number}?email=${encodeURIComponent(form.email)}&new=1`)
    })
  }

  return (
    <form onSubmit={submit}>
      <h1>Checkout</h1>
      <div className="checkout">
        <div className="stack">
          <div className="card">
            <div className="spread"><h2>Contact</h2>
              {!shopper && <Link to={`${base}/account?next=checkout`} className="small">Have an account? Sign in</Link>}
            </div>
            <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" required autoComplete="email" value={form.email} onChange={set('email')} disabled={!!shopper} /><div className="hint">{shopper ? 'Signed in. Updates go to this address.' : 'For your order confirmation and updates.'}</div></div>
            <div className="field"><label htmlFor="name">Full name</label><input id="name" required autoComplete="name" value={form.name} onChange={set('name')} /></div>
            <div className="field" style={{ marginBottom: 0 }}><label htmlFor="phone">Phone <span className="muted">(optional)</span></label><input id="phone" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} /><div className="hint">Only used if there's a problem with delivery.</div></div>
          </div>

          <fieldset className="card" style={{ margin: 0 }}>
            <legend className="sr-only">Delivery method</legend>
            <h2>Delivery</h2>
            {shipping_rates.map((r) => (
              <label key={r.id} className="option-row">
                <input type="radio" name="rate" checked={rateId === r.id} onChange={() => setRateId(r.id)} />
                <span style={{ flex: 1 }}><strong>{r.name}</strong><br /><span className="small muted">{deliveryEstimate(r)}</span></span>
                <strong>{r.free_over_pence != null && quote.subtotal_pence - quote.discount_pence >= r.free_over_pence ? 'Free' : r.price_pence ? gbp(r.price_pence) : 'Free'}</strong>
              </label>
            ))}
          </fieldset>

          {rate && !rate.is_pickup && (
            <div className="card">
              <h2>Delivery address</h2>
              {shopper && shopper.addresses.length > 1 && (
                <div className="field">
                  <label htmlFor="saved">Saved addresses</label>
                  <select id="saved" onChange={(e) => { const a = shopper.addresses[Number(e.target.value)]; setForm({ ...form, line1: a.line1, line2: a.line2, city: a.city, postcode: a.postcode }) }}>
                    {shopper.addresses.map((a, i) => <option key={i} value={i}>{a.label}: {a.line1}, {a.postcode}</option>)}
                  </select>
                </div>
              )}
              <div className="field"><label htmlFor="line1">Address line 1</label><input id="line1" required autoComplete="address-line1" value={form.line1} onChange={set('line1')} /></div>
              <div className="field"><label htmlFor="line2">Address line 2 <span className="muted">(optional)</span></label><input id="line2" autoComplete="address-line2" value={form.line2} onChange={set('line2')} /></div>
              <div className="row">
                <div style={{ flex: 2, minWidth: 160 }}><label htmlFor="city">Town or city</label><input id="city" required autoComplete="address-level2" value={form.city} onChange={set('city')} /></div>
                <div style={{ flex: 1, minWidth: 120 }}><label htmlFor="postcode">Postcode</label><input id="postcode" required autoComplete="postal-code" pattern="[A-Za-z]{1,2}[0-9][0-9A-Za-z]? ?[0-9][A-Za-z]{2}" title="A UK postcode, e.g. SW1A 1AA" value={form.postcode} onChange={set('postcode')} /></div>
              </div>
              {shopper && <label className="check" style={{ marginTop: 14 }}><input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />Save this address to my account</label>}
            </div>
          )}
          {rate?.is_pickup && <div className="alert alert-success">We'll email you when your order is ready to collect.</div>}
        </div>

        <div className="card" style={{ position: 'sticky', top: 140 }}>
          <h2>Order summary</h2>
          {quote.lines.map((l) => (
            <div key={l.variant_id} className="summary-line small">
              <span>{l.quantity} × {l.title}{optionLabel(l.options) && <span className="muted"> ({optionLabel(l.options)})</span>}</span>
              <span>{gbp(l.unit_price_pence * l.quantity)}</span>
            </div>
          ))}
          <hr style={{ border: 0, borderTop: '1px solid var(--border)' }} />
          <div className="row" style={{ flexWrap: 'nowrap', marginBottom: 6 }}>
            <label htmlFor="promo" className="sr-only">Discount code</label>
            <input id="promo" placeholder="Discount code" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} />
            <button type="button" className="btn" onClick={() => setPromo(promoInput.trim())}>Apply</button>
          </div>
          {quote.promo_valid === false && <p className="small" style={{ color: 'var(--error)' }}>That code isn't valid for this order.</p>}
          {quote.promo_valid && <p className="small" style={{ color: 'var(--success)' }}>Code applied.</p>}
          <Summary quote={quote} showShipping />
          {quote.problems.map((p) => <div key={p} className="alert alert-warn small" style={{ marginTop: 10 }}>{p}</div>)}
          <ErrorBox error={action.error} />
          <button className="btn btn-primary btn-block" style={{ marginTop: 12 }} disabled={action.busy || quote.problems.length > 0}>
            {action.busy ? 'Placing order…' : `Pay ${gbp(quote.total_pence)}`}
          </button>
          <p className="small muted" style={{ marginTop: 10, marginBottom: 0 }}>You'll pay securely by card through Stripe. {store.returns_window_days}-day returns.</p>
        </div>
      </div>
    </form>
  )
}

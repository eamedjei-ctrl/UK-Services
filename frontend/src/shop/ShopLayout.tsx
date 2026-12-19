import { useEffect, useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { cart, cedis, whatsappLink } from '../api'
import { ErrorBox, Icon, Loading } from '../components'
import { useApi } from '../hooks'
import type { Storefront } from '../types'
import { useShopper } from './Account'

export interface ShopContext extends Storefront {
  slug: string
  base: string
}
export const useShop = () => useOutletContext<ShopContext>()

export function useCartCount(slug: string) {
  const [count, setCount] = useState(() => cart.get(slug).reduce((n, l) => n + l.quantity, 0))
  useEffect(() => {
    const update = () => setCount(cart.get(slug).reduce((n, l) => n + l.quantity, 0))
    window.addEventListener('cart', update)
    window.addEventListener('storage', update)
    return () => { window.removeEventListener('cart', update); window.removeEventListener('storage', update) }
  }, [slug])
  return count
}

export default function ShopLayout() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const { data, error } = useApi<Storefront>(`/shop/${slug}`)
  const count = useCartCount(slug)
  const { shopper } = useShopper(slug)
  const [q, setQ] = useState('')

  useEffect(() => { if (data) document.title = data.store.name }, [data])

  if (error) return <div className="container" style={{ padding: 48 }}><ErrorBox error={error} /></div>
  if (!data) return <div className="container" style={{ padding: 48 }}><Loading /></div>

  const base = `/s/${slug}`
  const topLevel = data.categories.filter((c) => c.parent_id === null && c.in_menu)
  const freeOver = data.shipping_rates.find((r) => r.free_over_pence != null && !r.is_pickup)
  const pickup = data.shipping_rates.some((r) => r.is_pickup)
  const search = (e: FormEvent) => { e.preventDefault(); navigate(`${base}/shop?q=${encodeURIComponent(q)}`) }

  return (
    <>
      {data.store.template !== 'services' && <div className="promise-bar">
        {[freeOver && `Free delivery over ${cedis(freeOver.free_over_pence!)}`, pickup && 'Free pickup',
          `${data.store.returns_window_days}-day returns`].filter(Boolean).join(' · ')}
      </div>}
      <header className="shop-header">
        <div className="container">
          <div className="bar">
            <Link to={base} className="brand">{data.store.name}</Link>
            <div className="shop-actions">
              <form className="shop-search" role="search" onSubmit={search}>
                <label htmlFor="shop-q" className="sr-only">Search</label>
                <input id="shop-q" type="search" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
              </form>
              <Link to={`${base}/help`} className="head-link">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" /></svg>
                <span>Help</span>
              </Link>
              <Link to={`${base}/account`} className="head-link" aria-label={shopper ? `Your account (${shopper.name})` : 'Sign in'}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>
                <span>{shopper ? shopper.name.split(' ')[0] : 'Sign in'}</span>
              </Link>
              <Link to={`${base}/cart`} className="head-link cart-link" aria-label={`Basket, ${count} item${count === 1 ? '' : 's'}`}>
                <Icon name="cart" />{count > 0 && <span className="cart-count">{count}</span>}
                <span>Basket</span>
              </Link>
            </div>
          </div>
          <nav className="shop-nav" aria-label="Categories">
            <NavLink to={`${base}/shop`} end>{data.store.template === 'services' ? 'All services' : 'Shop all'}</NavLink>
            {data.store.template !== 'services' && <>
              <NavLink to={`${base}/shop?collection=new`}>New arrivals</NavLink>
              <NavLink to={`${base}/shop?collection=best`}>Best sellers</NavLink>
            </>}
            {topLevel.map((c) => <NavLink key={c.id} to={`${base}/c/${c.slug}`}>{c.name}</NavLink>)}
            {data.store.template !== 'services' && <NavLink to={`${base}/shop?collection=sale`} className="sale">Sale</NavLink>}
          </nav>
        </div>
      </header>
      <main className="shop-main">
        <div className="container">
          <Outlet context={{ ...data, slug, base } satisfies ShopContext} />
        </div>
      </main>
      <footer className="shop-footer">
        <div className="container grid-2">
          <div>
            <strong>{data.store.name}</strong>
            {data.store.contact_email && <p className="muted" style={{ marginTop: 6 }}>Questions? <a href={`mailto:${data.store.contact_email}`}>{data.store.contact_email}</a></p>}
          </div>
          <nav className="stack" style={{ gap: 6 }} aria-label="Help">
            <Link to={`${base}/help`}>Track an order</Link>
            <Link to={`${base}/help#returns`}>Returns</Link>
            <Link to={`${base}/help#contact`}>Contact us</Link>
            {data.store.whatsapp && <a href={whatsappLink(data.store.whatsapp, `Hello ${data.store.name}`)} target="_blank" rel="noreferrer">WhatsApp us</a>}
          </nav>
        </div>
      </footer>
    </>
  )
}

import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { gbp, toPence } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useApi } from '../hooks'
import type { ProductCard, ProductPage } from '../types'
import { useShop } from './ShopLayout'

export function ProductTile({ p, base }: { p: ProductCard; base: string }) {
  return (
    <Link to={`${base}/p/${p.slug}`} className="product-card">
      <div className="img">{p.image ? <img src={p.image} alt="" loading="lazy" /> : <span>No photo yet</span>}</div>
      <h3>{p.title}</h3>
      <div>
        <span className="price" style={p.compare_at_pence ? { color: 'var(--error)' } : undefined}>{gbp(p.price_from_pence)}</span>
        {p.compare_at_pence && <span className="was">{gbp(p.compare_at_pence)}</span>}
      </div>
      {!p.in_stock && <span className="badge" style={{ marginTop: 6 }}>Sold out</span>}
    </Link>
  )
}

export function ShopHome() {
  const { store, base, categories, slug } = useShop()
  const best = useApi<ProductPage>(`/shop/${slug}/products?collection=best&page_size=8`)
  const top = categories.filter((c) => c.parent_id === null && c.in_menu)
  return (
    <div className="stack" style={{ gap: 36 }}>
      <section className="card" style={{ background: 'var(--navy)', color: '#fff', border: 0, padding: '48px 32px' }}>
        <h1 style={{ fontSize: 'clamp(1.75rem, 4vw, 2.5rem)' }}>{store.name}</h1>
        {store.tagline && <p style={{ color: '#cbd5e1', fontSize: '1.125rem' }}>{store.tagline}</p>}
        <Link to={`${base}/shop`} className="btn" style={{ marginTop: 8 }}>Shop all</Link>
      </section>
      {top.length > 0 && (
        <section>
          <h2>Shop by category</h2>
          <div className="row">
            {top.map((c) => <Link key={c.id} to={`${base}/c/${c.slug}`} className="btn">{c.name}</Link>)}
          </div>
        </section>
      )}
      <section>
        <div className="spread"><h2>Best sellers</h2><Link to={`${base}/shop?collection=best`}>See all</Link></div>
        {best.loading && !best.data ? <Loading /> : !best.data?.items.length ? <Empty>New products are on their way.</Empty> : (
          <div className="product-grid">{best.data.items.map((p) => <ProductTile key={p.id} p={p} base={base} />)}</div>
        )}
      </section>
    </div>
  )
}

const TITLES: Record<string, string> = { new: 'New arrivals', best: 'Best sellers', sale: 'Sale' }

export function ShopListing() {
  const { slug, base, categories } = useShop()
  const { category } = useParams()
  const [params, setParams] = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const cat = categories.find((c) => c.slug === category)
  const parent = cat?.parent_id ? categories.find((c) => c.id === cat.parent_id) : undefined
  const children = categories.filter((c) => cat && c.parent_id === cat.id)

  const query = new URLSearchParams(params)
  if (category) query.set('category', category)
  if (!query.get('page_size')) query.set('page_size', '24')
  const { data, error, loading } = useApi<ProductPage>(`/shop/${slug}/products?${query}`)

  const facets = useApi<Record<string, string[]>>(`/shop/${slug}/facets${category ? `?category=${category}` : ''}`)

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)))
    next.delete('page')
    setParams(next)
  }
  const toggleOption = (name: string, value: string) => {
    const key = `${name}:${value}`
    const next = new URLSearchParams(params)
    const current = next.getAll('option')
    next.delete('option')
    ;(current.includes(key) ? current.filter((x) => x !== key) : [...current, key]).forEach((o) => next.append('option', o))
    setParams(next)
  }

  const title = cat?.name ?? (params.get('q') ? `Results for "${params.get('q')}"` : TITLES[params.get('collection') ?? ''] ?? 'Shop all')
  const page = Number(params.get('page') ?? 1)
  const pages = data ? Math.ceil(data.total / 24) : 1

  const filters = (
    <aside className={`filters ${filtersOpen ? '' : 'filters-closed'}`} id="filters" aria-label="Filters">
      {children.length > 0 && <>
        <h3>Category</h3>
        <div>{children.map((c) => <Link key={c.id} to={`${base}/c/${c.slug}`} className="chip">{c.name}</Link>)}</div>
      </>}
      <h3>Price</h3>
      <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
        <input aria-label="Minimum price in pounds" inputMode="decimal" placeholder="£ min" defaultValue={params.get('min_price') ? Number(params.get('min_price')) / 100 : ''}
          onBlur={(e) => update({ min_price: e.target.value ? String(toPence(e.target.value)) : null })} />
        <input aria-label="Maximum price in pounds" inputMode="decimal" placeholder="£ max" defaultValue={params.get('max_price') ? Number(params.get('max_price')) / 100 : ''}
          onBlur={(e) => update({ max_price: e.target.value ? String(toPence(e.target.value)) : null })} />
      </div>
      {Object.entries(facets.data ?? {}).map(([name, values]) => (
        <div key={name}>
          <h3>{name}</h3>
          <div>{values.map((v) => (
            <button key={v} className="chip" aria-pressed={params.getAll('option').includes(`${name}:${v}`)} onClick={() => toggleOption(name, v)}>{v}</button>
          ))}</div>
        </div>
      ))}
      <h3>Availability</h3>
      <label className="check"><input type="checkbox" checked={params.get('in_stock') === 'true'} onChange={(e) => update({ in_stock: e.target.checked ? 'true' : null })} />In stock only</label>
    </aside>
  )

  return (
    <>
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 8 }}>
        <Link to={base}>Home</Link>{parent && <> › <Link to={`${base}/c/${parent.slug}`}>{parent.name}</Link></>}{cat && <> › {cat.name}</>}
      </nav>
      <div className="spread" style={{ marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>{title}</h1>
        <div className="row">
          <button className="btn btn-sm filters-toggle" aria-controls="filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>Filters</button>
          <label htmlFor="sort" className="sr-only">Sort by</label>
          <select id="sort" style={{ width: 'auto' }} value={params.get('sort') ?? 'featured'} onChange={(e) => update({ sort: e.target.value })}>
            <option value="featured">Featured</option><option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option>
          </select>
        </div>
      </div>
      <div className="listing">
        {filters}
        <div>
          <ErrorBox error={error} />
          {loading && !data ? <Loading /> : !data?.items.length ? <Empty>Nothing matches. Try removing a filter.</Empty> : (
            <>
              <p className="small muted">{data.total} item{data.total === 1 ? '' : 's'}</p>
              <div className="product-grid">{data.items.map((p) => <ProductTile key={p.id} p={p} base={base} />)}</div>
              {pages > 1 && (
                <nav className="row" style={{ justifyContent: 'center', marginTop: 24 }} aria-label="Pages">
                  <button className="btn btn-sm" disabled={page <= 1} onClick={() => { params.set('page', String(page - 1)); setParams(params) }}>Previous</button>
                  <span className="small">Page {page} of {pages}</span>
                  <button className="btn btn-sm" disabled={page >= pages} onClick={() => { params.set('page', String(page + 1)); setParams(params) }}>Next</button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}

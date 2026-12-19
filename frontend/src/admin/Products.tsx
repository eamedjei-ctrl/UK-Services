import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, cedis, toPence, uploadPhoto } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useAction, useApi } from '../hooks'
import type { Category, Product, ProductStatus, Variant } from '../types'
import { useAdmin } from './AdminLayout'

const STATUS_TONE: Record<ProductStatus, string> = { active: 'badge-success', draft: '', archived: '' }
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

/** Flatten the category tree into indented options: "Clothing › Men". */
export function categoryOptions(cats: Category[]) {
  const out: { id: number; label: string; depth: number }[] = []
  const walk = (parent: number | null, prefix: string, depth: number) =>
    cats.filter((c) => c.parent_id === parent).sort((a, b) => a.position - b.position).forEach((c) => {
      const label = prefix ? `${prefix} › ${c.name}` : c.name
      out.push({ id: c.id, label, depth })
      walk(c.id, label, depth + 1)
    })
  walk(null, '', 0)
  return out
}

export function Products() {
  const { store, base } = useAdmin()
  const [tab, setTab] = useState<'products' | 'categories'>('products')
  return (
    <>
      <div className="page-head">
        <h1>Products</h1>
        <Link to={`${base}/products/new`} className="btn btn-primary">Add product</Link>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" className="tab" aria-selected={tab === 'products'} onClick={() => setTab('products')}>All products</button>
        <button role="tab" className="tab" aria-selected={tab === 'categories'} onClick={() => setTab('categories')}>Categories</button>
      </div>
      {tab === 'products' ? <ProductList storeId={store.id} base={base} /> : <Categories storeId={store.id} />}
    </>
  )
}

function ProductList({ storeId, base }: { storeId: number; base: string }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const { data, error, loading } = useApi<Product[]>(`/admin/${storeId}/products?q=${encodeURIComponent(q)}&status=${status}`)
  const cats = useApi<Category[]>(`/admin/${storeId}/categories`)
  const catName = Object.fromEntries(categoryOptions(cats.data ?? []).map((c) => [c.id, c.label]))

  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <input type="search" aria-label="Search products" placeholder="Search products" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Status" style={{ maxWidth: 180 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option>
        </select>
      </div>
      <ErrorBox error={error} />
      <div className="card card-tight">
        {loading && !data ? <div style={{ padding: 16 }}><Loading /></div> : !data?.length ? <Empty>No products yet. <Link to={`${base}/products/new`}>Add your first one</Link>.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th>Category</th><th>Status</th><th className="num">Stock</th><th className="num">Price</th></tr></thead>
              <tbody>
                {data.map((p) => {
                  const stock = p.variants.reduce((n, v) => n + v.stock, 0)
                  const prices = p.variants.map((v) => v.price_pence)
                  return (
                    <tr key={p.id} className="clickable" onClick={() => navigate(`${base}/products/${p.id}`)}>
                      <td><Link to={`${base}/products/${p.id}`}>{p.title}</Link><div className="small muted">{p.variants.length} variant{p.variants.length === 1 ? '' : 's'}</div></td>
                      <td className="small">{p.category_id ? catName[p.category_id] : '—'}</td>
                      <td><span className={`badge ${STATUS_TONE[p.status]}`}>{p.status}</span></td>
                      <td className="num">{stock === 0 ? <span className="badge badge-error">Out of stock</span> : stock}</td>
                      <td className="num">{cedis(Math.min(...prices))}{prices.some((x) => x !== prices[0]) && '+'}</td>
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

function Categories({ storeId }: { storeId: number }) {
  const { data, error, reload } = useApi<Category[]>(`/admin/${storeId}/categories`)
  const action = useAction()
  const [name, setName] = useState('')
  const [parent, setParent] = useState('')
  const options = categoryOptions(data ?? [])

  const add = (e: FormEvent) => {
    e.preventDefault()
    action.run(async () => {
      const parentCat = data?.find((c) => c.id === Number(parent))
      await api(`/admin/${storeId}/categories`, {
        body: { name, slug: parentCat ? `${parentCat.slug}-${slugify(name)}` : slugify(name), parent_id: parent ? Number(parent) : null,
          position: data?.filter((c) => c.parent_id === (parent ? Number(parent) : null)).length ?? 0 },
      })
      setName('')
      reload()
    })
  }
  const update = (c: Category, patch: Partial<Category>) =>
    action.run(async () => { await api(`/admin/${storeId}/categories/${c.id}`, { method: 'PUT', body: { ...c, ...patch } }); reload() })
  const remove = (c: Category) =>
    window.confirm(`Delete "${c.name}"? Products in it move up to its parent category.`) &&
    action.run(async () => { await api(`/admin/${storeId}/categories/${c.id}`, { method: 'DELETE' }); reload() })

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Keep the top-level menu short and use subcategories where customers need them. The shop only shows categories that have products in them.</p>
      <ErrorBox error={error || action.error} />
      <div className="card card-tight">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Category</th><th>In menu</th><th className="num">Order</th><th /></tr></thead>
            <tbody>
              {options.map(({ id, depth }) => {
                const c = data!.find((x) => x.id === id)!
                return (
                  <tr key={id}>
                    <td style={{ paddingLeft: 16 + depth * 24 }}>{depth > 0 && <span className="muted">↳ </span>}{c.name}<div className="small muted">/{c.slug}</div></td>
                    <td><input type="checkbox" aria-label={`Show ${c.name} in menu`} checked={c.in_menu} onChange={(e) => update(c, { in_menu: e.target.checked })} /></td>
                    <td className="num">
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                        <button className="btn btn-sm" aria-label={`Move ${c.name} up`} onClick={() => update(c, { position: c.position - 1 })}>↑</button>
                        <button className="btn btn-sm" aria-label={`Move ${c.name} down`} onClick={() => update(c, { position: c.position + 1 })}>↓</button>
                      </div>
                    </td>
                    <td className="num"><button className="btn btn-sm btn-danger" onClick={() => remove(c)}>Delete</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      <form className="card row" onSubmit={add} style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <label htmlFor="cname">New category</label>
          <input id="cname" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shoes" />
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <label htmlFor="cparent">Inside</label>
          <select id="cparent" value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">Top level</option>
            {options.filter((o) => o.depth < 2).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>
        <button className="btn btn-primary" disabled={action.busy}>Add category</button>
      </form>
    </div>
  )
}

// ---- Product editor ---------------------------------------------------------

type VariantDraft = Omit<Variant, 'price_pence' | 'compare_at_pence'> & { price: string; compare: string }

const blankVariant = (options: Record<string, string> = {}, from?: VariantDraft): VariantDraft => ({
  options, sku: '', price: from?.price ?? '', compare: from?.compare ?? '', stock: 0, low_stock_threshold: from?.low_stock_threshold ?? 3,
})

const ATTRIBUTE_PRESETS: Record<string, string[]> = {
  cars: ['Make', 'Model', 'Year', 'Mileage', 'Fuel', 'Gearbox', 'Colour', 'MOT expiry'],
  services: ['Duration', 'Area covered', 'Availability'],
  retail: ['Material', 'Care', 'Dimensions'],
}

export function ProductEdit() {
  const { store, base } = useAdmin()
  const { productId } = useParams()
  const isNew = productId === 'new'
  const navigate = useNavigate()
  const cats = useApi<Category[]>(`/admin/${store.id}/categories`)
  const existing = useApi<Product>(isNew ? null : `/admin/${store.id}/products/${productId}`)
  const action = useAction()
  const upload = useAction()
  const [saved, setSaved] = useState(false)

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [status, setStatus] = useState<ProductStatus>('draft')
  const [optionNames, setOptionNames] = useState<string[]>([])
  const [optionValues, setOptionValues] = useState<Record<string, string>>({})
  const [attributes, setAttributes] = useState<[string, string][]>(
    (ATTRIBUTE_PRESETS[store.template] ?? []).map((k) => [k, '']))
  const [variants, setVariants] = useState<VariantDraft[]>([blankVariant()])

  useEffect(() => {
    const p = existing.data
    if (!p) return
    setTitle(p.title); setSlug(p.slug); setDescription(p.description); setCategoryId(p.category_id ? String(p.category_id) : '')
    setImages(p.images); setStatus(p.status); setOptionNames(p.option_names)
    setOptionValues(Object.fromEntries(p.option_names.map((n) => [n, [...new Set(p.variants.map((v) => v.options[n]))].join(', ')])))
    setAttributes(Object.entries(p.attributes).map(([k, v]) => [k, String(v)]))
    setVariants(p.variants.map((v) => ({ ...v, price: (v.price_pence / 100).toFixed(2), compare: v.compare_at_pence ? (v.compare_at_pence / 100).toFixed(2) : '' })))
  }, [existing.data])

  /** Rebuild the variant table from the option values, keeping prices/stock already typed in. */
  const generate = () => {
    const names = optionNames.filter(Boolean)
    const lists = names.map((n) => (optionValues[n] ?? '').split(',').map((s) => s.trim()).filter(Boolean))
    if (lists.some((l) => !l.length)) return action.setError('Give every option at least one value, separated by commas.')
    let combos: Record<string, string>[] = [{}]
    names.forEach((n, i) => { combos = combos.flatMap((c) => lists[i].map((v) => ({ ...c, [n]: v }))) })
    const key = (o: Record<string, string>) => names.map((n) => o[n]).join('|')
    const byKey = new Map(variants.map((v) => [key(v.options), v]))
    setVariants(combos.map((o) => byKey.get(key(o)) ?? blankVariant(o, variants[0])))
    action.setError(null)
  }

  const setVariant = (i: number, patch: Partial<VariantDraft>) =>
    setVariants(variants.map((v, j) => (j === i ? { ...v, ...patch } : v)))

  const save = (e: FormEvent, nextStatus?: ProductStatus) => {
    e.preventDefault()
    action.run(async () => {
      const body = {
        title, slug: slug || slugify(title), description, images: images.filter(Boolean), status: nextStatus ?? status,
        category_id: categoryId ? Number(categoryId) : null,
        option_names: optionNames.filter(Boolean),
        attributes: Object.fromEntries(attributes.filter(([k, v]) => k && v)),
        variants: variants.map(({ price, compare, ...v }) => {
          if (!price || isNaN(toPence(price))) throw new Error('Every variant needs a price.')
          return { ...v, price_pence: toPence(price), compare_at_pence: compare ? toPence(compare) : null }
        }),
      }
      const p = await api<Product>(isNew ? `/admin/${store.id}/products` : `/admin/${store.id}/products/${productId}`,
        { method: isNew ? 'POST' : 'PUT', body })
      setStatus(p.status)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
      if (isNew) navigate(`${base}/products/${p.id}`, { replace: true })
      else existing.setData(p)
    })
  }

  if (!isNew && existing.loading && !existing.data) return <Loading />

  return (
    <form onSubmit={(e) => save(e)}>
      <p className="small"><Link to={`${base}/products`}>← Products</Link></p>
      <div className="page-head">
        <div>
          <h1>{isNew ? 'Add product' : title || 'Edit product'}</h1>
          {!isNew && <span className={`badge ${STATUS_TONE[status]}`}>{status}</span>}
        </div>
        <div className="row">
          {!isNew && (
            <a className="btn" href={`/s/${store.slug}/p/${existing.data?.slug}?preview=1`} target="_blank" rel="noreferrer">Preview</a>
          )}
          <button className={`btn ${status === 'active' ? 'btn-primary' : ''}`} disabled={action.busy}>Save</button>
          {status !== 'active' && (
            <button type="button" className="btn btn-primary" disabled={action.busy} onClick={(e) => save(e, 'active')}>Save & publish</button>
          )}
        </div>
      </div>
      <ErrorBox error={action.error || existing.error} />
      {saved && <div className="alert alert-success" role="status">Saved.</div>}

      <div className="checkout">
        <div className="stack">
          <div className="card">
            <div className="field">
              <label htmlFor="title">Title</label>
              <input id="title" required value={title} onChange={(e) => { setTitle(e.target.value); if (isNew) setSlug(slugify(e.target.value)) }} />
            </div>
            <div className="field">
              <label htmlFor="desc">Description</label>
              <textarea id="desc" rows={6} value={description} onChange={(e) => setDescription(e.target.value)} />
              <div className="hint">Say what it is, who it's for, sizing or fit, and what's included.</div>
            </div>
          </div>

          <div className="card">
            <h2>Photos</h2>
            <p className="small muted">JPG, PNG or WebP, up to 5 MB each. The first photo is the main one.</p>
            <ErrorBox error={upload.error} />
            {images.filter(Boolean).length > 0 && (
              <div className="photo-grid">
                {images.filter(Boolean).map((url, i) => (
                  <div className="photo-item" key={url + i}>
                    <img src={url} alt={`Photo ${i + 1}`} />
                    {i === 0 && <span className="badge">Main</span>}
                    <div className="row" style={{ gap: 4 }}>
                      {i > 0 && <button type="button" className="btn btn-sm" onClick={() => setImages([url, ...images.filter((x) => x && x !== url)])}>Make main</button>}
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => setImages(images.filter((x) => x !== url))}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <label className="btn btn-sm" style={{ marginTop: 8 }} aria-disabled={upload.busy}>
              {upload.busy ? 'Uploading…' : 'Upload photos'}
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={upload.busy}
                onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; upload.run(async () => {
                  const urls: string[] = []
                  for (const f of files) urls.push(await uploadPhoto(store.id, f))
                  setImages((prev) => [...prev.filter(Boolean), ...urls])
                }) }} />
            </label>
          </div>

          <div className="card">
            <h2>Options</h2>
            <p className="small muted">Add options such as Size or Colour, then list their values. Leave this empty for a single item.</p>
            {optionNames.map((n, i) => (
              <div className="row field" key={i} style={{ alignItems: 'flex-end' }}>
                <div style={{ width: 160 }}>
                  <label htmlFor={`on${i}`}>Option</label>
                  <input id={`on${i}`} value={n} placeholder="Size" onChange={(e) => {
                    const old = optionNames[i]
                    setOptionNames(optionNames.map((x, j) => (j === i ? e.target.value : x)))
                    setOptionValues({ ...optionValues, [e.target.value]: optionValues[old] ?? '' })
                  }} />
                </div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label htmlFor={`ov${i}`}>Values</label>
                  <input id={`ov${i}`} value={optionValues[n] ?? ''} placeholder="S, M, L, XL" onChange={(e) => setOptionValues({ ...optionValues, [n]: e.target.value })} />
                </div>
                <button type="button" className="btn btn-sm" onClick={() => setOptionNames(optionNames.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            <div className="row">
              {optionNames.length < 3 && <button type="button" className="btn btn-sm" onClick={() => setOptionNames([...optionNames, ''])}>Add option</button>}
              {optionNames.length > 0 && <button type="button" className="btn btn-sm btn-primary" onClick={generate}>Update variants</button>}
            </div>
          </div>

          <div className="card card-tight">
            <div className="panel-head"><h2>Price & stock</h2></div>
            <div className="table-wrap">
              <table>
                <thead><tr>{optionNames.length > 0 && <th>Variant</th>}<th>Price (GH₵)</th><th>Was (GH₵)</th><th>Stock</th><th>Alert at</th><th>SKU</th></tr></thead>
                <tbody>
                  {variants.map((v, i) => {
                    const label = Object.values(v.options).join(' / ') || 'Item'
                    return (
                      <tr key={i}>
                        {optionNames.length > 0 && <td>{label}</td>}
                        <td><input aria-label={`${label} price`} inputMode="decimal" required value={v.price} style={{ minWidth: 90 }} onChange={(e) => setVariant(i, { price: e.target.value })} /></td>
                        <td><input aria-label={`${label} was price`} inputMode="decimal" value={v.compare} style={{ minWidth: 90 }} onChange={(e) => setVariant(i, { compare: e.target.value })} /></td>
                        <td><input aria-label={`${label} stock`} type="number" min={0} value={v.stock} style={{ minWidth: 80 }} onChange={(e) => setVariant(i, { stock: Number(e.target.value) })} /></td>
                        <td><input aria-label={`${label} low stock alert`} type="number" min={0} value={v.low_stock_threshold} style={{ minWidth: 70 }} onChange={(e) => setVariant(i, { low_stock_threshold: Number(e.target.value) })} /></td>
                        <td><input aria-label={`${label} SKU`} value={v.sku} style={{ minWidth: 110 }} onChange={(e) => setVariant(i, { sku: e.target.value })} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="small muted" style={{ padding: '0 16px' }}>A "was" price shows the item as on sale.</p>
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="field">
              <label htmlFor="status">Visibility</label>
              <select id="status" value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)}>
                <option value="draft">Draft (hidden from customers)</option>
                <option value="active">Active (on sale)</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="cat">Category</label>
              <select id="cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">None</option>
                {categoryOptions(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="slug">Web address</label>
              <input id="slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
              <div className="hint">/s/{store.slug}/p/{slug || '…'}</div>
            </div>
          </div>
          <div className="card">
            <h2>Details</h2>
            <p className="small muted">Shown as a spec list on the product page.</p>
            {attributes.map(([k, v], i) => (
              <div className="row field" key={i}>
                <input aria-label="Detail name" value={k} style={{ flex: 1 }} onChange={(e) => setAttributes(attributes.map((a, j) => (j === i ? [e.target.value, a[1]] : a)))} />
                <input aria-label={`${k || 'Detail'} value`} value={v} style={{ flex: 1 }} onChange={(e) => setAttributes(attributes.map((a, j) => (j === i ? [a[0], e.target.value] : a)))} />
              </div>
            ))}
            <button type="button" className="btn btn-sm" onClick={() => setAttributes([...attributes, ['', '']])}>Add detail</button>
          </div>
          {!isNew && status !== 'archived' && (
            <button type="button" className="btn btn-danger" onClick={() => window.confirm('Archive this product? It will be hidden from the shop.') &&
              action.run(async () => { await api(`/admin/${store.id}/products/${productId}`, { method: 'DELETE' }); navigate(`${base}/products`) })}>
              Archive product
            </button>
          )}
        </div>
      </div>
    </form>
  )
}

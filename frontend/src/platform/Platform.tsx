import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, auth } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useAction, useApi } from '../hooks'
import type { Store, Template } from '../types'

function Header() {
  const navigate = useNavigate()
  return (
    <header className="platform-header">
      <div className="container">
        <Link to="/" className="logo">UK Services</Link>
        <nav className="row">
          {auth.token ? (
            <>
              <Link to="/stores">My stores</Link>
              <button className="link-btn" style={{ color: '#cbd5e1' }}
                onClick={() => { auth.set(null); navigate('/') }}>Log out</button>
            </>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link to="/signup" className="btn btn-sm" style={{ color: 'var(--navy)' }}>Start selling</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}

export function Landing() {
  const features = [
    ['Your own online shop', 'A fast, mobile-friendly storefront with categories, search and filters, at your own web address.'],
    ['Built for any business', 'Sell clothing and homeware, list cars with full specs, or take bookings for services.'],
    ['Orders made simple', 'Pick lists, packing, tracking numbers and customer updates from one dashboard.'],
    ['Secure checkout', 'Card payments through Stripe, in pounds, paid straight to your bank account.'],
  ]
  return (
    <>
      <Header />
      <section className="hero">
        <div className="container">
          <h1>Sell online across the UK, whatever your business.</h1>
          <p>Set up a shop, add your products and start taking orders. From clothing to cars to cleaning services.</p>
          <Link to={auth.token ? '/stores' : '/signup'} className="btn btn-primary">Create your store</Link>
        </div>
      </section>
      <main className="container">
        <div className="feature-grid">
          {features.map(([title, body]) => (
            <div className="card" key={title}>
              <h2 style={{ fontSize: '1.0625rem' }}>{title}</h2>
              <p className="muted" style={{ margin: 0 }}>{body}</p>
            </div>
          ))}
        </div>
      </main>
    </>
  )
}

function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const navigate = useNavigate()
  const { busy, error, run } = useAction()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      const path = mode === 'login' ? '/auth/login' : '/auth/register'
      const body = mode === 'login' ? { email: form.email, password: form.password } : form
      const { access_token } = await api<{ access_token: string }>(path, { body })
      auth.set(access_token)
      navigate(mode === 'login' ? '/stores' : '/stores/new')
    })
  }

  return (
    <>
      <Header />
      <main className="container">
        <form className="card auth-box" onSubmit={submit}>
          <h1>{mode === 'login' ? 'Log in' : 'Create your account'}</h1>
          <ErrorBox error={error} />
          {mode === 'signup' && (
            <div className="field">
              <label htmlFor="name">Your name</label>
              <input id="name" required autoComplete="name" value={form.name} onChange={set('name')} />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required autoComplete="email" value={form.email} onChange={set('email')} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" required minLength={8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={form.password} onChange={set('password')} />
            {mode === 'signup' && <div className="hint">At least 8 characters.</div>}
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
          <p className="small muted" style={{ marginTop: 16 }}>
            {mode === 'login'
              ? <>New here? <Link to="/signup">Create an account</Link></>
              : <>Already have an account? <Link to="/login">Log in</Link></>}
          </p>
        </form>
      </main>
    </>
  )
}

export const Login = () => <AuthForm mode="login" />
export const Signup = () => <AuthForm mode="signup" />

export function StoreList() {
  const { data, error, loading } = useApi<{ store: Store; role: string }[]>('/stores')
  return (
    <>
      <Header />
      <main className="container" style={{ padding: '32px 20px' }}>
        <div className="spread" style={{ marginBottom: 20 }}>
          <h1 style={{ margin: 0 }}>Your stores</h1>
          <Link to="/stores/new" className="btn btn-primary">New store</Link>
        </div>
        <ErrorBox error={error} />
        {loading ? <Loading /> : !data?.length ? (
          <div className="card"><Empty>You don't have a store yet. <Link to="/stores/new">Create one</Link>.</Empty></div>
        ) : (
          <div className="grid-2">
            {data.map(({ store, role }) => (
              <div className="card" key={store.id}>
                <div className="spread">
                  <h2 style={{ margin: 0 }}>{store.name}</h2>
                  <span className="badge">{role}</span>
                </div>
                <p className="muted small" style={{ margin: '6px 0 16px' }}>/s/{store.slug} · {store.template}</p>
                <div className="row">
                  <Link to={`/admin/${store.id}`} className="btn btn-primary btn-sm">Open dashboard</Link>
                  <Link to={`/s/${store.slug}`} className="btn btn-sm">View shop</Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  )
}

const TEMPLATES: { value: Template; title: string; body: string }[] = [
  { value: 'retail', title: 'Shop', body: 'Clothing, homeware, electronics, gifts. Sizes, colours and stock.' },
  { value: 'cars', title: 'Car dealer', body: 'Vehicles with make, model, year and mileage, plus parts.' },
  { value: 'services', title: 'Services', body: 'Bookable services, packages and gift vouchers.' },
]

export function NewStore() {
  const navigate = useNavigate()
  const { busy, error, run } = useAction()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [template, setTemplate] = useState<Template>('retail')
  const autoSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      const store = await api<Store>('/stores', { body: { name, slug, template } })
      navigate(`/admin/${store.id}`)
    })
  }

  return (
    <>
      <Header />
      <main className="container">
        <form className="card" style={{ maxWidth: 640, margin: '40px auto' }} onSubmit={submit}>
          <h1>Create your store</h1>
          <ErrorBox error={error} />
          <div className="field">
            <label htmlFor="sname">Store name</label>
            <input id="sname" required value={name}
              onChange={(e) => { setName(e.target.value); if (!slugEdited) setSlug(autoSlug(e.target.value)) }} />
          </div>
          <div className="field">
            <label htmlFor="slug">Web address</label>
            <input id="slug" required pattern="[a-z0-9](?:[a-z0-9-]*[a-z0-9])?" value={slug}
              onChange={(e) => { setSlug(e.target.value); setSlugEdited(true) }} />
            <div className="hint">Your shop will be at /s/{slug || 'your-store'}. Lower-case letters, numbers and dashes.</div>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: '0 0 16px' }}>
            <legend style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 6 }}>What do you sell?</legend>
            {TEMPLATES.map((t) => (
              <label key={t.value} className="option-row">
                <input type="radio" name="template" value={t.value} checked={template === t.value}
                  onChange={() => setTemplate(t.value)} />
                <span><strong>{t.title}</strong><br /><span className="muted small">{t.body}</span></span>
              </label>
            ))}
            <div className="hint">This sets starting categories and delivery options. You can change them later.</div>
          </fieldset>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create store'}</button>
        </form>
      </main>
    </>
  )
}

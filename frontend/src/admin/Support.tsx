import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, dateTime, cedis, statusLabel } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useAction, useApi } from '../hooks'
import type { ReturnRequest, Ticket } from '../types'
import { useAdmin } from './AdminLayout'

type Ret = ReturnRequest & { order_number: number }

const RETURN_TONE: Record<Ret['status'], string> = {
  requested: 'badge-warn', approved: 'badge-teal', received: 'badge-teal', refunded: 'badge-success', rejected: '',
}

export default function Support() {
  const [tab, setTab] = useState<'returns' | 'questions'>('returns')
  return (
    <>
      <div className="page-head"><h1>Returns & support</h1></div>
      <div className="tabs" role="tablist">
        <button role="tab" className="tab" aria-selected={tab === 'returns'} onClick={() => setTab('returns')}>Returns</button>
        <button role="tab" className="tab" aria-selected={tab === 'questions'} onClick={() => setTab('questions')}>Customer questions</button>
      </div>
      {tab === 'returns' ? <Returns /> : <Questions />}
    </>
  )
}

function Returns() {
  const { store, base, refreshCounts } = useAdmin()
  const { data, error, loading, reload } = useApi<Ret[]>(`/admin/${store.id}/returns`)
  const action = useAction()
  const move = (r: Ret, status: Ret['status'], restock = true) =>
    action.run(async () => { await api(`/admin/${store.id}/returns/${r.id}`, { body: { status, restock } }); reload(); refreshCounts() })

  if (loading && !data) return <Loading />
  return (
    <>
      <ErrorBox error={error || action.error} />
      {!data?.length ? <div className="card"><Empty>No return requests.</Empty></div> : (
        <div className="stack">
          {data.map((r) => (
            <div className="card" key={r.id}>
              <div className="spread">
                <div className="row">
                  <strong>Return for <Link to={`${base}/orders/${r.order_number}`}>order #{r.order_number}</Link></strong>
                  <span className={`badge ${RETURN_TONE[r.status]}`}>{statusLabel(r.status)}</span>
                  <span className="badge">{r.kind === 'exchange' ? 'Exchange' : 'Refund'}</span>
                </div>
                <span className="small muted">{dateTime(r.created_at)}</span>
              </div>
              <p style={{ margin: '10px 0' }}>"{r.reason}"</p>
              <p className="small muted">{r.items.reduce((n, i) => n + i.quantity, 0)} item(s)
                {r.restocked && ' · Returned to stock'}{r.refund_pence > 0 && ` · Refunded ${cedis(r.refund_pence)}`}</p>
              <div className="row">
                {r.status === 'requested' && <>
                  <button className="btn btn-primary btn-sm" disabled={action.busy} onClick={() => move(r, 'approved')}>Approve</button>
                  <button className="btn btn-sm btn-danger" disabled={action.busy} onClick={() => move(r, 'rejected')}>Reject</button>
                </>}
                {r.status === 'approved' && <>
                  <button className="btn btn-primary btn-sm" disabled={action.busy} onClick={() => move(r, 'received', true)}>Received, put back in stock</button>
                  <button className="btn btn-sm" disabled={action.busy} onClick={() => move(r, 'received', false)}>Received, damaged (don't restock)</button>
                </>}
                {r.status === 'received' && (
                  <button className="btn btn-primary btn-sm" disabled={action.busy} onClick={() => move(r, 'refunded')}>
                    {r.kind === 'exchange' ? 'Mark exchange complete' : 'Issue refund'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Questions() {
  const { store, refreshCounts } = useAdmin()
  const [status, setStatus] = useState<'open' | 'closed'>('open')
  const { data, error, loading, reload } = useApi<Ticket[]>(`/admin/${store.id}/tickets?status=${status}`)
  const action = useAction()
  const [replies, setReplies] = useState<Record<number, string>>({})

  const reply = (t: Ticket, close: boolean) =>
    action.run(async () => {
      await api(`/admin/${store.id}/tickets/${t.id}/reply`, { body: { message: replies[t.id] || 'Closing this conversation.', close } })
      setReplies({ ...replies, [t.id]: '' })
      reload()
      refreshCounts()
    })

  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <button className="chip" aria-pressed={status === 'open'} onClick={() => setStatus('open')}>Open</button>
        <button className="chip" aria-pressed={status === 'closed'} onClick={() => setStatus('closed')}>Closed</button>
      </div>
      <ErrorBox error={error || action.error} />
      {loading && !data ? <Loading /> : !data?.length ? <div className="card"><Empty>No {status} questions.</Empty></div> : (
        <div className="stack">
          {data.map((t) => (
            <div className="card" key={t.id}>
              <div className="spread">
                <strong>{t.subject}</strong>
                <span className="small muted">{t.name || t.email}{t.order_number && ` · order #${t.order_number}`}</span>
              </div>
              <ul className="timeline" style={{ margin: '8px 0 12px' }}>
                {t.messages.map((m, i) => (
                  <li key={i}>
                    <div className="small muted">{m.from === 'store' ? 'You' : t.name || t.email} · {dateTime(m.at)}</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
                  </li>
                ))}
              </ul>
              {t.status === 'open' && <>
                <label htmlFor={`r${t.id}`} className="sr-only">Reply</label>
                <textarea id={`r${t.id}`} placeholder={`Reply to ${t.email}`} value={replies[t.id] ?? ''} onChange={(e) => setReplies({ ...replies, [t.id]: e.target.value })} />
                <div className="row" style={{ marginTop: 10 }}>
                  <button className="btn btn-primary btn-sm" disabled={!replies[t.id]?.trim() || action.busy} onClick={() => reply(t, false)}>Send reply</button>
                  <button className="btn btn-sm" disabled={action.busy} onClick={() => reply(t, true)}>{replies[t.id]?.trim() ? 'Send & close' : 'Close'}</button>
                </div>
              </>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

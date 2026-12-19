import { useState } from 'react'
import { api, dateTime, statusLabel } from '../api'
import { Empty, ErrorBox, Loading } from '../components'
import { useAction, useApi } from '../hooks'
import type { Booking, BookingStatus } from '../types'
import { useAdmin } from './AdminLayout'

type View = 'requests' | 'upcoming' | 'past'

const BOOKING_TONE: Record<BookingStatus, string> = {
  requested: 'badge-warn', confirmed: 'badge-teal', completed: 'badge-success', declined: '', cancelled: '',
}

const EMPTY: Record<View, string> = {
  requests: 'No booking requests waiting.',
  upcoming: 'No confirmed bookings coming up.',
  past: 'No past bookings yet.',
}

export default function Bookings() {
  const { store, refreshCounts } = useAdmin()
  const [view, setView] = useState<View>('requests')
  const { data, error, loading, reload } = useApi<Booking[]>(`/admin/${store.id}/bookings?view=${view}`)
  const action = useAction()
  const [notes, setNotes] = useState<Record<number, string>>({})

  const move = (b: Booking, status: BookingStatus) =>
    action.run(async () => {
      await api(`/admin/${store.id}/bookings/${b.id}`, { body: { status, store_note: notes[b.id] ?? '' } })
      setNotes({ ...notes, [b.id]: '' })
      reload()
      refreshCounts()
    })

  return (
    <>
      <div className="page-head"><h1>Bookings</h1></div>
      <div className="tabs" role="tablist">
        <button role="tab" className="tab" aria-selected={view === 'requests'} onClick={() => setView('requests')}>Requests</button>
        <button role="tab" className="tab" aria-selected={view === 'upcoming'} onClick={() => setView('upcoming')}>Confirmed</button>
        <button role="tab" className="tab" aria-selected={view === 'past'} onClick={() => setView('past')}>Past</button>
      </div>
      <ErrorBox error={error || action.error} />
      {loading && !data ? <Loading /> : !data?.length ? <div className="card"><Empty>{EMPTY[view]}</Empty></div> : (
        <div className="stack">
          {data.map((b) => (
            <div className="card" key={b.id}>
              <div className="spread">
                <div className="row">
                  <strong>{dateTime(b.starts_at)}</strong>
                  <span className={`badge ${BOOKING_TONE[b.status]}`}>{statusLabel(b.status)}</span>
                </div>
                <span className="small muted">Requested {dateTime(b.created_at)}</span>
              </div>
              <p style={{ margin: '10px 0 4px' }}>
                <strong>{b.name}</strong>{b.product_title && <> · {b.product_title}</>}
              </p>
              <p className="small muted">
                <a href={`mailto:${b.email}`}>{b.email}</a>{b.phone && <> · <a href={`tel:${b.phone}`}>{b.phone}</a></>}
              </p>
              {b.notes && <p style={{ whiteSpace: 'pre-wrap' }}>"{b.notes}"</p>}
              {b.store_note && <p className="small muted">Your note: {b.store_note}</p>}
              {(b.status === 'requested' || b.status === 'confirmed') && <>
                <label htmlFor={`bn${b.id}`} className="sr-only">Note to customer</label>
                <textarea id={`bn${b.id}`} placeholder="Note to the customer (optional)" value={notes[b.id] ?? ''}
                  onChange={(e) => setNotes({ ...notes, [b.id]: e.target.value })} style={{ minHeight: 64 }} />
                <div className="row" style={{ marginTop: 10 }}>
                  {b.status === 'requested' ? <>
                    <button className="btn btn-primary btn-sm" disabled={action.busy} onClick={() => move(b, 'confirmed')}>Confirm</button>
                    <button className="btn btn-sm btn-danger" disabled={action.busy} onClick={() => move(b, 'declined')}>Decline</button>
                  </> : <>
                    <button className="btn btn-primary btn-sm" disabled={action.busy} onClick={() => move(b, 'completed')}>Mark done</button>
                    <button className="btn btn-sm btn-danger" disabled={action.busy} onClick={() => move(b, 'cancelled')}>Cancel booking</button>
                  </>}
                </div>
              </>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

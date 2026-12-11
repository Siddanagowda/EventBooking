import { useCallback, useEffect, useState } from 'react'
import { extractApiErrorMessage } from '../api/client'
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  listUpcomingEvents,
  updateEvent,
} from '../api/events'
import { AddSeatsModal } from '../components/admin/AddSeatsModal'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import { EventFormModal } from '../components/admin/EventFormModal'
import { useAuth } from '../context/AuthContext'
import type { EventCreatePayload, EventItem, EventUpdatePayload } from '../types/event'
import { formatCurrency, formatEventDateTime } from '../utils/format'

export function AdminPage() {
  const { user } = useAuth()
  const [events, setEvents] = useState<EventItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const [formState, setFormState] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    event: EventItem | null
  }>({ open: false, mode: 'create', event: null })
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [seatsTarget, setSeatsTarget] = useState<EventItem | null>(null)
  const [seatsError, setSeatsError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const loadEvents = useCallback(async () => {
    setIsLoading(true)
    setPageError(null)
    try {
      const data = await listUpcomingEvents()
      setEvents(data)
    } catch (error) {
      setPageError(extractApiErrorMessage(error, 'Unable to load events for administration.'))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadEvents()
  }, [loadEvents])

  const handleCreate = async (payload: EventCreatePayload) => {
    setFormError(null)
    setStatusMessage(null)
    setIsSubmitting(true)
    try {
      const created = await createEvent(payload)
      setFormState({ open: false, mode: 'create', event: null })
      setStatusMessage(`Created event "${created.name}" (${created.event_code}).`)
      await loadEvents()
    } catch (error) {
      setFormError(extractApiErrorMessage(error, 'Failed to create event.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleEdit = async (eventId: number, payload: EventUpdatePayload) => {
    setFormError(null)
    setStatusMessage(null)
    setIsSubmitting(true)
    try {
      const updated = await updateEvent(eventId, payload)
      setFormState({ open: false, mode: 'create', event: null })
      setStatusMessage(`Updated event "${updated.name}".`)
      await loadEvents()
    } catch (error) {
      setFormError(extractApiErrorMessage(error, 'Failed to update event.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleAddSeats = async (eventId: number, seats: number) => {
    setSeatsError(null)
    setStatusMessage(null)
    setIsSubmitting(true)
    try {
      const updated = await addEventSeats(eventId, seats)
      setSeatsTarget(null)
      setStatusMessage(
        `Added ${seats} seat(s) to "${updated.name}" (${updated.available_seats} / ${updated.total_seats} available).`,
      )
      await loadEvents()
    } catch (error) {
      setSeatsError(extractApiErrorMessage(error, 'Failed to add seats.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleteError(null)
    setStatusMessage(null)
    setIsSubmitting(true)
    try {
      await deleteEvent(deleteTarget.id)
      const deletedName = deleteTarget.name
      setDeleteTarget(null)
      setStatusMessage(`Deleted event "${deletedName}".`)
      await loadEvents()
    } catch (error) {
      setDeleteError(extractApiErrorMessage(error, 'Failed to delete event.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-700">
              Admin Only
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Admin Console</h1>
            <p className="mt-1 text-sm text-slate-600">
              Signed in as administrator{' '}
              <span className="font-medium text-slate-900">{user?.email}</span>. Create, update,
              expand capacity, or remove upcoming events.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setFormError(null)
              setFormState({ open: true, mode: 'create', event: null })
            }}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            Add event
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {statusMessage}
        </div>
      )}

      {pageError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {pageError}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading events...</div>
        ) : events.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No upcoming events yet. Click &ldquo;Add event&rdquo; to create one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Venue</th>
                  <th className="px-4 py-3">Date &amp; time</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {events.map((eventItem) => (
                  <tr key={eventItem.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {eventItem.event_code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{eventItem.name}</p>
                      <p className="text-xs text-slate-500">{eventItem.category}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{eventItem.venue}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {formatEventDateTime(eventItem.event_datetime)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {formatCurrency(eventItem.ticket_price)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {eventItem.available_seats} / {eventItem.total_seats}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFormError(null)
                            setFormState({ open: true, mode: 'edit', event: eventItem })
                          }}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSeatsError(null)
                            setSeatsTarget(eventItem)
                          }}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Add seats
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteTarget(eventItem)
                          }}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formState.open && (
        <EventFormModal
          mode={formState.mode}
          initialEvent={formState.event}
          onClose={() => setFormState({ open: false, mode: 'create', event: null })}
          onSubmitCreate={handleCreate}
          onSubmitEdit={handleEdit}
          isSubmitting={isSubmitting}
          errorMessage={formError}
        />
      )}

      {seatsTarget && (
        <AddSeatsModal
          event={seatsTarget}
          onClose={() => setSeatsTarget(null)}
          onSubmit={handleAddSeats}
          isSubmitting={isSubmitting}
          errorMessage={seatsError}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Confirm deletion"
          description={`Are you sure you want to delete "${deleteTarget.name}" (${deleteTarget.event_code})? Events with existing bookings cannot be deleted.`}
          confirmLabel="Confirm delete"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
          isLoading={isSubmitting}
          errorMessage={deleteError}
        />
      )}
    </section>
  )
}

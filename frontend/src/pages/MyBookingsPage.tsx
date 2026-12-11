import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { cancelBooking, fetchMyBookings } from '../api/bookings'
import { extractApiErrorMessage } from '../api/client'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import type { BookingWithEventItem } from '../types/event'
import { formatCurrency, formatEventDateTime, isEventStarted } from '../utils/format'

export function MyBookingsPage() {
  const [bookings, setBookings] = useState<BookingWithEventItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const [cancelTarget, setCancelTarget] = useState<BookingWithEventItem | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [isCancelling, setIsCancelling] = useState(false)

  const loadBookings = useCallback(async () => {
    setIsLoading(true)
    setPageError(null)
    try {
      const data = await fetchMyBookings()
      setBookings(data)
    } catch (error) {
      setPageError(extractApiErrorMessage(error, 'Unable to load your bookings.'))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadBookings()
  }, [loadBookings])

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return
    setCancelError(null)
    setStatusMessage(null)
    setIsCancelling(true)
    try {
      const cancelled = await cancelBooking(cancelTarget.id)
      setCancelTarget(null)
      setStatusMessage(
        `Cancelled ${cancelled.tickets} ticket(s) for "${cancelled.event.name}".`,
      )
      await loadBookings()
    } catch (error) {
      setCancelError(extractApiErrorMessage(error, 'Unable to cancel booking.'))
    } finally {
      setIsCancelling(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Booking History
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">My Bookings</h1>
            <p className="mt-1 text-sm text-slate-600">
              Review your ticket reservations and cancel eligible upcoming bookings.
            </p>
          </div>
          <Link
            to="/dashboard"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Browse events
          </Link>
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

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading your bookings...
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">You have no bookings yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Explore upcoming events on your dashboard to reserve tickets.
          </p>
          <div className="mt-5">
            <Link
              to="/dashboard"
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Browse upcoming events
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const isConfirmed = booking.status === 'confirmed'
            const eventStarted = isEventStarted(booking.event.event_datetime)
            const canCancel = isConfirmed && !eventStarted

            return (
              <article
                key={booking.id}
                aria-label={`Booking for ${booking.event.name}`}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-lg font-bold text-slate-900">{booking.event.name}</h2>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                          isConfirmed
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {booking.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{booking.event.venue}</p>
                  </div>

                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => {
                        setCancelError(null)
                        setCancelTarget(booking)
                      }}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      Cancel booking
                    </button>
                  )}
                </div>

                <dl className="mt-4 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Event date &amp; time</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {formatEventDateTime(booking.event.event_datetime)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Tickets</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{booking.tickets}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Total price</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {formatCurrency(booking.total_price)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Booked on</dt>
                    <dd className="mt-0.5 text-slate-700">
                      {formatEventDateTime(booking.booked_at)}
                    </dd>
                  </div>
                </dl>
              </article>
            )
          })}
        </div>
      )}

      {cancelTarget && (
        <ConfirmDialog
          title="Cancel booking"
          description={`Are you sure you want to cancel ${cancelTarget.tickets} ticket(s) for "${cancelTarget.event.name}"?`}
          confirmLabel="Confirm cancellation"
          onCancel={() => {
            setCancelError(null)
            setCancelTarget(null)
          }}
          onConfirm={handleConfirmCancel}
          isLoading={isCancelling}
          errorMessage={cancelError}
        />
      )}
    </section>
  )
}

import { useState } from 'react'
import type { EventItem } from '../../types/event'
import { formatCurrency, formatEventDateTime, isEventStarted } from '../../utils/format'

interface EventDetailsModalProps {
  event: EventItem
  onClose: () => void
  onBook: (event: EventItem, tickets: number) => Promise<void>
  isBooking: boolean
  errorMessage: string | null
}

export function EventDetailsModal({
  event,
  onClose,
  onBook,
  isBooking,
  errorMessage,
}: EventDetailsModalProps) {
  const [ticketInput, setTicketInput] = useState('1')

  const soldOut = event.available_seats <= 0
  const started = isEventStarted(event.event_datetime)
  const bookingDisabled = soldOut || started || isBooking

  const handleBook = async () => {
    await onBook(event, Number(ticketInput))
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-details-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {event.category}
            </span>
            <h2
              id="event-details-title"
              className="mt-2 text-2xl font-bold tracking-tight text-slate-900"
            >
              {event.name}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-slate-500">Code: {event.event_code}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          {event.description || 'No additional description provided for this event.'}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
          <div>
            <dt className="text-xs font-medium text-slate-500">Venue</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{event.venue}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Date &amp; time</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {formatEventDateTime(event.event_datetime)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Ticket price</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {formatCurrency(event.ticket_price)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Availability</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {event.available_seats} / {event.total_seats} seats
            </dd>
          </div>
        </dl>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {errorMessage}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
          <label htmlFor="modal-tickets" className="text-sm font-medium text-slate-700">
            Ticket quantity
          </label>
          <input
            id="modal-tickets"
            type="number"
            min={1}
            step={1}
            disabled={bookingDisabled}
            value={ticketInput}
            onChange={(e) => setTicketInput(e.target.value)}
            className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
          />
          <button
            type="button"
            disabled={bookingDisabled}
            onClick={handleBook}
            className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          >
            {soldOut
              ? 'Sold out'
              : started
                ? 'Event started'
                : isBooking
                  ? 'Booking...'
                  : 'Confirm booking'}
          </button>
        </div>
      </div>
    </div>
  )
}

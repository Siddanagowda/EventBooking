import { useState } from 'react'
import type { EventItem } from '../../types/event'
import { formatCurrency, formatEventDateTime, isEventStarted } from '../../utils/format'

interface EventCardProps {
  event: EventItem
  onViewDetails: (event: EventItem) => void
  onBook: (event: EventItem, tickets: number) => Promise<void>
  isBooking: boolean
}

export function EventCard({ event, onViewDetails, onBook, isBooking }: EventCardProps) {
  const [ticketInput, setTicketInput] = useState('1')

  const soldOut = event.available_seats <= 0
  const started = isEventStarted(event.event_datetime)
  const bookingDisabled = soldOut || started || isBooking

  const handleBookClick = async () => {
    const parsed = Number(ticketInput)
    await onBook(event, parsed)
  }

  return (
    <article
      aria-label={event.name}
      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
            {event.category}
          </span>
          {soldOut ? (
            <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
              Sold Out
            </span>
          ) : started ? (
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
              Started
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              {event.available_seats} seats available
            </span>
          )}
        </div>

        <h3 className="mt-3 text-lg font-bold tracking-tight text-slate-900">{event.name}</h3>

        <dl className="mt-3 space-y-1.5 text-sm text-slate-600">
          <div className="flex items-center justify-between gap-2">
            <dt className="font-medium text-slate-500">Venue</dt>
            <dd className="text-right font-medium text-slate-800">{event.venue}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-medium text-slate-500">Date &amp; time</dt>
            <dd className="text-right text-slate-800">
              {formatEventDateTime(event.event_datetime)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-medium text-slate-500">Ticket price</dt>
            <dd className="text-right font-semibold text-slate-900">
              {formatCurrency(event.ticket_price)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4 space-y-3">
        <div className="flex items-center gap-2">
          <label
            htmlFor={`card-tickets-${event.id}`}
            className="text-xs font-semibold text-slate-600"
          >
            Tickets
          </label>
          <input
            id={`card-tickets-${event.id}`}
            type="number"
            min={1}
            step={1}
            disabled={bookingDisabled}
            value={ticketInput}
            onChange={(e) => setTicketInput(e.target.value)}
            className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
          />
          <button
            type="button"
            disabled={bookingDisabled}
            onClick={handleBookClick}
            className="flex-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          >
            {soldOut ? 'Sold out' : started ? 'Event started' : isBooking ? 'Booking...' : 'Book'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onViewDetails(event)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          View details
        </button>
      </div>
    </article>
  )
}

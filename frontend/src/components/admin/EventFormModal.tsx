import { useState, type FormEvent } from 'react'
import type { EventCreatePayload, EventItem, EventUpdatePayload } from '../../types/event'
import { toDateTimeLocalInputValue } from '../../utils/format'

interface EventFormModalProps {
  mode: 'create' | 'edit'
  initialEvent?: EventItem | null
  onClose: () => void
  onSubmitCreate: (payload: EventCreatePayload) => Promise<void>
  onSubmitEdit: (eventId: number, payload: EventUpdatePayload) => Promise<void>
  isSubmitting: boolean
  errorMessage: string | null
}

export function EventFormModal({
  mode,
  initialEvent,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
  isSubmitting,
  errorMessage,
}: EventFormModalProps) {
  const [eventCode, setEventCode] = useState(initialEvent?.event_code ?? '')
  const [name, setName] = useState(initialEvent?.name ?? '')
  const [venue, setVenue] = useState(initialEvent?.venue ?? '')
  const [category, setCategory] = useState(initialEvent?.category ?? '')
  const [description, setDescription] = useState(initialEvent?.description ?? '')
  const [eventDatetime, setEventDatetime] = useState(
    initialEvent ? toDateTimeLocalInputValue(initialEvent.event_datetime) : '',
  )
  const [ticketPrice, setTicketPrice] = useState(
    initialEvent ? String(initialEvent.ticket_price) : '',
  )
  const [totalSeats, setTotalSeats] = useState(
    initialEvent ? String(initialEvent.total_seats) : '',
  )
  const [validationError, setValidationError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setValidationError(null)

    if (
      !eventCode.trim() ||
      !name.trim() ||
      !venue.trim() ||
      !category.trim() ||
      !eventDatetime ||
      ticketPrice.trim() === '' ||
      totalSeats.trim() === ''
    ) {
      setValidationError('Please fill in all required event fields.')
      return
    }

    const parsedSeats = Number(totalSeats)
    if (!Number.isInteger(parsedSeats) || parsedSeats <= 0) {
      setValidationError('Total seats must be a positive whole number.')
      return
    }

    const parsedPrice = Number(ticketPrice)
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setValidationError('Ticket price must be zero or greater.')
      return
    }

    const isoDatetime = new Date(eventDatetime).toISOString()

    if (mode === 'create') {
      await onSubmitCreate({
        event_code: eventCode.trim(),
        name: name.trim(),
        venue: venue.trim(),
        category: category.trim(),
        description: description.trim() ? description.trim() : null,
        event_datetime: isoDatetime,
        ticket_price: ticketPrice.trim(),
        total_seats: parsedSeats,
      })
      return
    }

    if (initialEvent) {
      const updates: EventUpdatePayload = {}
      if (eventCode.trim() !== initialEvent.event_code) updates.event_code = eventCode.trim()
      if (name.trim() !== initialEvent.name) updates.name = name.trim()
      if (venue.trim() !== initialEvent.venue) updates.venue = venue.trim()
      if (category.trim() !== initialEvent.category) updates.category = category.trim()
      const nextDesc = description.trim() ? description.trim() : null
      if (nextDesc !== initialEvent.description) updates.description = nextDesc
      if (eventDatetime !== toDateTimeLocalInputValue(initialEvent.event_datetime)) {
        updates.event_datetime = isoDatetime
      }
      if (ticketPrice.trim() !== String(initialEvent.ticket_price)) {
        updates.ticket_price = ticketPrice.trim()
      }
      if (parsedSeats !== initialEvent.total_seats) {
        updates.total_seats = parsedSeats
      }
      await onSubmitEdit(initialEvent.id, updates)
    }
  }

  const displayedError = validationError ?? errorMessage

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-form-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4">
          <h2 id="event-form-title" className="text-xl font-bold text-slate-900">
            {mode === 'create' ? 'Create event' : 'Edit event'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
        </div>

        {displayedError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {displayedError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="event-code" className="block text-xs font-semibold text-slate-700">
                Event code
              </label>
              <input
                id="event-code"
                type="text"
                value={eventCode}
                onChange={(e) => setEventCode(e.target.value)}
                placeholder="EVT-2027-01"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label htmlFor="event-category" className="block text-xs font-semibold text-slate-700">
                Category
              </label>
              <input
                id="event-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Music"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="event-name" className="block text-xs font-semibold text-slate-700">
              Event name
            </label>
            <input
              id="event-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Symphony Under the Stars"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label htmlFor="event-venue" className="block text-xs font-semibold text-slate-700">
              Venue
            </label>
            <input
              id="event-venue"
              type="text"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Grand Civic Hall"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label htmlFor="event-price" className="block text-xs font-semibold text-slate-700">
                Ticket price ($)
              </label>
              <input
                id="event-price"
                type="number"
                min="0"
                step="0.01"
                value={ticketPrice}
                onChange={(e) => setTicketPrice(e.target.value)}
                placeholder="49.99"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div className="sm:col-span-1">
              <label htmlFor="event-seats" className="block text-xs font-semibold text-slate-700">
                Total seats
              </label>
              <input
                id="event-seats"
                type="number"
                min="1"
                step="1"
                value={totalSeats}
                onChange={(e) => setTotalSeats(e.target.value)}
                placeholder="150"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div className="sm:col-span-1">
              <label htmlFor="event-datetime" className="block text-xs font-semibold text-slate-700">
                Date &amp; time
              </label>
              <input
                id="event-datetime"
                type="datetime-local"
                value={eventDatetime}
                onChange={(e) => setEventDatetime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="event-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Description (optional)
            </label>
            <textarea
              id="event-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Highlights, lineup, or seating notes..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {isSubmitting
                ? 'Saving...'
                : mode === 'create'
                  ? 'Save event'
                  : 'Update event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

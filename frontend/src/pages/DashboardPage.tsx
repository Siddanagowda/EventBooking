import { useCallback, useEffect, useState } from 'react'
import { extractApiErrorMessage } from '../api/client'
import { bookEventTickets, listUpcomingEvents, searchEvents } from '../api/events'
import { EventCard } from '../components/events/EventCard'
import { EventDetailsModal } from '../components/events/EventDetailsModal'
import { EventSearchBar } from '../components/events/EventSearchBar'
import { useAuth } from '../context/AuthContext'
import type { EventItem, EventSearchParams } from '../types/event'
import { formatCurrency } from '../utils/format'

const EMPTY_FILTERS: EventSearchParams = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPrice: '',
  maxPrice: '',
}

export function DashboardPage() {
  const { user } = useAuth()
  const [events, setEvents] = useState<EventItem[]>([])
  const [filters, setFilters] = useState<EventSearchParams>(EMPTY_FILTERS)
  const [activeFilters, setActiveFilters] = useState<EventSearchParams>(EMPTY_FILTERS)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [bookingSuccess, setBookingSuccess] = useState<string | null>(null)
  const [bookingEventId, setBookingEventId] = useState<number | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null)

  const fetchEvents = useCallback(async (params: EventSearchParams) => {
    setIsLoading(true)
    setErrorMessage(null)
    try {
      const hasFilters = Object.values(params).some((val) => typeof val === 'string' && val.trim() !== '')
      const data = hasFilters ? await searchEvents(params) : await listUpcomingEvents()
      setEvents(data)
      setSelectedEvent((current) =>
        current ? (data.find((item) => item.id === current.id) ?? current) : null,
      )
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, 'Unable to load upcoming events.'))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchEvents(EMPTY_FILTERS)
  }, [fetchEvents])

  const handleSearch = () => {
    setBookingSuccess(null)
    setActiveFilters(filters)
    void fetchEvents(filters)
  }

  const handleClearFilters = () => {
    setBookingSuccess(null)
    setFilters(EMPTY_FILTERS)
    setActiveFilters(EMPTY_FILTERS)
    void fetchEvents(EMPTY_FILTERS)
  }

  const handleBook = async (event: EventItem, tickets: number) => {
    setErrorMessage(null)
    setBookingSuccess(null)
    setBookingEventId(event.id)
    try {
      const booking = await bookEventTickets(event.id, tickets)
      setBookingSuccess(
        `Confirmed ${booking.tickets} ticket(s) for ${event.name} (${formatCurrency(booking.total_price)}).`,
      )
      await fetchEvents(activeFilters)
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, 'Booking failed. Please check ticket quantity and availability.'),
      )
    } finally {
      setBookingEventId(null)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Upcoming Events
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Welcome, {user?.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Browse upcoming events, filter by venue or price, and book available seats.
            </p>
          </div>
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-3.5 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Role: {user?.role}
          </span>
        </div>
      </div>

      <EventSearchBar
        filters={filters}
        onChange={setFilters}
        onSearch={handleSearch}
        onClear={handleClearFilters}
        isLoading={isLoading}
      />

      {bookingSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {bookingSuccess}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading upcoming events...
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">No upcoming events found</h2>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing or adjusting your search filters.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((eventItem) => (
            <EventCard
              key={eventItem.id}
              event={eventItem}
              onViewDetails={setSelectedEvent}
              onBook={handleBook}
              isBooking={bookingEventId === eventItem.id}
            />
          ))}
        </div>
      )}

      {selectedEvent && (
        <EventDetailsModal
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onBook={handleBook}
          isBooking={bookingEventId === selectedEvent.id}
          errorMessage={errorMessage}
        />
      )}
    </section>
  )
}

import type {
  BookingResponse,
  EventCreatePayload,
  EventItem,
  EventSearchParams,
  EventUpdatePayload,
} from '../types/event'
import { apiClient } from './client'

function buildSearchQueryParams(filters: EventSearchParams): Record<string, string> {
  const params: Record<string, string> = {}

  if (filters.name?.trim()) {
    params.name = filters.name.trim()
  }
  if (filters.venue?.trim()) {
    params.venue = filters.venue.trim()
  }
  if (filters.category?.trim()) {
    params.category = filters.category.trim()
  }
  if (filters.startDate) {
    params.start_date = new Date(`${filters.startDate}T00:00:00`).toISOString()
  }
  if (filters.endDate) {
    params.end_date = new Date(`${filters.endDate}T23:59:59.999`).toISOString()
  }
  if (filters.minPrice !== undefined && filters.minPrice.trim() !== '') {
    params.min_price = filters.minPrice.trim()
  }
  if (filters.maxPrice !== undefined && filters.maxPrice.trim() !== '') {
    params.max_price = filters.maxPrice.trim()
  }

  return params
}

export async function listUpcomingEvents(): Promise<EventItem[]> {
  const response = await apiClient.get<EventItem[]>('/api/events')
  return response.data
}

export async function searchEvents(filters: EventSearchParams): Promise<EventItem[]> {
  const params = buildSearchQueryParams(filters)
  if (Object.keys(params).length === 0) {
    return listUpcomingEvents()
  }
  const response = await apiClient.get<EventItem[]>('/api/events/search', { params })
  return response.data
}

export async function createEvent(payload: EventCreatePayload): Promise<EventItem> {
  const response = await apiClient.post<EventItem>('/api/events', payload)
  return response.data
}

export async function updateEvent(
  eventId: number,
  payload: EventUpdatePayload,
): Promise<EventItem> {
  const response = await apiClient.put<EventItem>(`/api/events/${eventId}`, payload)
  return response.data
}

export async function deleteEvent(eventId: number): Promise<void> {
  await apiClient.delete(`/api/events/${eventId}`)
}

export async function bookEventTickets(
  eventId: number,
  tickets: number,
): Promise<BookingResponse> {
  const response = await apiClient.post<BookingResponse>(`/api/events/${eventId}/book`, {
    tickets,
  })
  return response.data
}

export async function addEventSeats(eventId: number, seats: number): Promise<EventItem> {
  const response = await apiClient.post<EventItem>(`/api/events/${eventId}/add-seats`, {
    seats,
  })
  return response.data
}

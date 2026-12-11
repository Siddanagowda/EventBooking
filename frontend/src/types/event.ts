export interface EventItem {
  id: number
  event_code: string
  name: string
  venue: string
  category: string
  description: string | null
  event_datetime: string
  ticket_price: string | number
  total_seats: number
  available_seats: number
  created_at: string
  updated_at: string
}

export interface EventCreatePayload {
  event_code: string
  name: string
  venue: string
  category: string
  description?: string | null
  event_datetime: string
  ticket_price: string
  total_seats: number
}

export interface EventUpdatePayload {
  event_code?: string
  name?: string
  venue?: string
  category?: string
  description?: string | null
  event_datetime?: string
  ticket_price?: string
  total_seats?: number
  available_seats?: number
}

export interface EventSearchParams {
  name?: string
  venue?: string
  category?: string
  startDate?: string
  endDate?: string
  minPrice?: string
  maxPrice?: string
}

export interface BookingResponse {
  id: number
  user_id: number
  event_id: number
  tickets: number
  total_price: string | number
  booked_at: string
  status: 'confirmed' | 'cancelled'
}

export interface BookingWithEventItem extends BookingResponse {
  event: EventItem
}

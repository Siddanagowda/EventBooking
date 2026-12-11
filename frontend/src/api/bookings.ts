import type { BookingWithEventItem } from '../types/event'
import { apiClient } from './client'

export async function fetchMyBookings(): Promise<BookingWithEventItem[]> {
  const response = await apiClient.get<BookingWithEventItem[]>('/api/bookings/me')
  return response.data
}

export async function cancelBooking(bookingId: number): Promise<BookingWithEventItem> {
  const response = await apiClient.post<BookingWithEventItem>(`/api/bookings/${bookingId}/cancel`)
  return response.data
}

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios, { AxiosHeaders } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../App'
import { apiClient } from '../api/client'
import { AuthProvider } from '../context/AuthContext'
import type { BookingWithEventItem } from '../types/event'
import { formatEventDateTime } from '../utils/format'
import { TOKEN_STORAGE_KEY, USER_STORAGE_KEY } from '../utils/token'

function encodeBase64Url(obj: object): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function setUserSession() {
  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' })
  const payload = encodeBase64Url({
    sub: '10',
    role: 'user',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })
  sessionStorage.setItem(TOKEN_STORAGE_KEY, `${header}.${payload}.sig`)
  sessionStorage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify({
      id: 10,
      name: 'Jane Booker',
      email: 'jane@example.com',
      role: 'user',
    }),
  )
}

function renderBookingsPage() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/bookings']}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  )
}

const UPCOMING_CONFIRMED: BookingWithEventItem = {
  id: 201,
  user_id: 10,
  event_id: 1,
  tickets: 2,
  total_price: '120.00',
  booked_at: '2026-12-10T10:15:00Z',
  status: 'confirmed',
  event: {
    id: 1,
    event_code: 'SYMP-01',
    name: 'Symphony Gala',
    venue: 'Grand Theater',
    category: 'Music',
    description: 'Classical evening',
    event_datetime: '2099-07-15T19:00:00Z',
    ticket_price: '60.00',
    total_seats: 100,
    available_seats: 40,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  },
}

const ALREADY_CANCELLED: BookingWithEventItem = {
  id: 202,
  user_id: 10,
  event_id: 2,
  tickets: 3,
  total_price: '90.00',
  booked_at: '2026-12-09T09:00:00Z',
  status: 'cancelled',
  event: {
    id: 2,
    event_code: 'ROCK-02',
    name: 'Indie Rock Night',
    venue: 'Echo Arena',
    category: 'Music',
    description: 'Live rock bands',
    event_datetime: '2099-08-20T20:00:00Z',
    ticket_price: '30.00',
    total_seats: 200,
    available_seats: 150,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  },
}

const PAST_CONFIRMED: BookingWithEventItem = {
  id: 203,
  user_id: 10,
  event_id: 3,
  tickets: 1,
  total_price: '25.00',
  booked_at: '2020-01-01T08:00:00Z',
  status: 'confirmed',
  event: {
    id: 3,
    event_code: 'PAST-03',
    name: 'Past Tech Talk',
    venue: 'Hall C',
    category: 'Technology',
    description: null,
    event_datetime: '2020-02-01T18:00:00Z',
    ticket_price: '25.00',
    total_seats: 50,
    available_seats: 10,
    created_at: '2020-01-01T08:00:00Z',
    updated_at: '2020-01-01T08:00:00Z',
  },
}

describe('Phase 9 My Bookings & Cancellation UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    setUserSession()
  })

  it('displays booking list with event details, ticket count, total price, dates, and statuses', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ data: [UPCOMING_CONFIRMED, ALREADY_CANCELLED] })

    renderBookingsPage()

    expect(screen.getByText(/loading your bookings/i)).toBeInTheDocument()

    const confirmedCard = await screen.findByRole('article', {
      name: 'Booking for Symphony Gala',
    })
    expect(getSpy).toHaveBeenCalledWith('/api/bookings/me')
    expect(within(confirmedCard).getByText('Grand Theater')).toBeInTheDocument()
    expect(
      within(confirmedCard).getByText(
        formatEventDateTime(UPCOMING_CONFIRMED.event.event_datetime),
      ),
    ).toBeInTheDocument()
    expect(within(confirmedCard).getByText('2')).toBeInTheDocument()
    expect(within(confirmedCard).getByText('$120.00')).toBeInTheDocument()
    expect(
      within(confirmedCard).getByText(formatEventDateTime(UPCOMING_CONFIRMED.booked_at)),
    ).toBeInTheDocument()
    expect(within(confirmedCard).getByText('confirmed')).toBeInTheDocument()

    const cancelledCard = screen.getByRole('article', {
      name: 'Booking for Indie Rock Night',
    })
    expect(within(cancelledCard).getByText('Echo Arena')).toBeInTheDocument()
    expect(within(cancelledCard).getByText('$90.00')).toBeInTheDocument()
    expect(within(cancelledCard).getByText('cancelled')).toBeInTheDocument()
  })

  it('displays empty state when user has no bookings', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: [] })

    renderBookingsPage()

    expect(
      await screen.findByRole('heading', { name: /you have no bookings yet/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /browse upcoming events/i })).toHaveAttribute(
      'href',
      '/dashboard',
    )
  })

  it('shows Cancel button only for confirmed upcoming bookings and hides it for past or cancelled ones', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: [UPCOMING_CONFIRMED, ALREADY_CANCELLED, PAST_CONFIRMED],
    })

    renderBookingsPage()

    const upcomingCard = await screen.findByRole('article', {
      name: 'Booking for Symphony Gala',
    })
    expect(
      within(upcomingCard).getByRole('button', { name: /cancel booking/i }),
    ).toBeInTheDocument()

    const cancelledCard = screen.getByRole('article', {
      name: 'Booking for Indie Rock Night',
    })
    expect(
      within(cancelledCard).queryByRole('button', { name: /cancel booking/i }),
    ).not.toBeInTheDocument()

    const pastCard = screen.getByRole('article', {
      name: 'Booking for Past Tech Talk',
    })
    expect(
      within(pastCard).queryByRole('button', { name: /cancel booking/i }),
    ).not.toBeInTheDocument()
  })

  it('asks for confirmation before cancelling and aborts when dismissed', async () => {
    const user = userEvent.setup()
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: [UPCOMING_CONFIRMED] })
    const postSpy = vi.spyOn(apiClient, 'post')

    renderBookingsPage()

    const card = await screen.findByRole('article', { name: 'Booking for Symphony Gala' })
    await user.click(within(card).getByRole('button', { name: /cancel booking/i }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/are you sure you want to cancel 2 ticket/i)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: /^cancel$/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(postSpy).not.toHaveBeenCalled()
  })

  it('cancels booking upon confirmation, refreshes list, and shows success banner', async () => {
    const user = userEvent.setup()
    const cancelledCopy: BookingWithEventItem = {
      ...UPCOMING_CONFIRMED,
      status: 'cancelled',
    }
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ data: [UPCOMING_CONFIRMED] })
      .mockResolvedValueOnce({ data: [cancelledCopy] })
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: cancelledCopy })

    renderBookingsPage()

    const card = await screen.findByRole('article', { name: 'Booking for Symphony Gala' })
    await user.click(within(card).getByRole('button', { name: /cancel booking/i }))
    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/bookings/201/cancel')
    })
    expect(getSpy).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Cancelled 2 ticket(s) for "Symphony Gala".',
    )

    const refreshedCard = screen.getByRole('article', { name: 'Booking for Symphony Gala' })
    expect(within(refreshedCard).getByText('cancelled')).toBeInTheDocument()
    expect(
      within(refreshedCard).queryByRole('button', { name: /cancel booking/i }),
    ).not.toBeInTheDocument()
  })

  it('displays clear error notification when cancellation request fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: [UPCOMING_CONFIRMED] })
    const conflictErr = new axios.AxiosError(
      'Conflict',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 409,
        statusText: 'Conflict',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { detail: 'Booking is already cancelled.' },
      },
    )
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(conflictErr)

    renderBookingsPage()

    const card = await screen.findByRole('article', { name: 'Booking for Symphony Gala' })
    await user.click(within(card).getByRole('button', { name: /cancel booking/i }))
    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Booking is already cancelled.')
  })

  it('displays error state when fetching bookings fails', async () => {
    const serverErr = new axios.AxiosError(
      'Server Error',
      'ERR_BAD_RESPONSE',
      undefined,
      undefined,
      {
        status: 500,
        statusText: 'Internal Server Error',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { detail: 'Failed to query bookings.' },
      },
    )
    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(serverErr)

    renderBookingsPage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Failed to query bookings.')
  })
})

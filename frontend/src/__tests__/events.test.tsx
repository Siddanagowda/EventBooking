import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios, { AxiosHeaders } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../App'
import { apiClient } from '../api/client'
import { AuthProvider } from '../context/AuthContext'
import type { EventItem } from '../types/event'
import { TOKEN_STORAGE_KEY, USER_STORAGE_KEY } from '../utils/token'

function encodeBase64Url(obj: object): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function setSession(role: 'user' | 'admin') {
  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' })
  const payload = encodeBase64Url({
    sub: role === 'admin' ? '99' : '10',
    role,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })
  sessionStorage.setItem(TOKEN_STORAGE_KEY, `${header}.${payload}.sig`)
  sessionStorage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify({
      id: role === 'admin' ? 99 : 10,
      name: role === 'admin' ? 'Admin Boss' : 'Jane Booker',
      email: role === 'admin' ? 'admin@example.com' : 'jane@example.com',
      role,
    }),
  )
}

function renderAt(route: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[route]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  )
}

const SAMPLE_EVENTS: EventItem[] = [
  {
    id: 1,
    event_code: 'JAZZ-01',
    name: 'Midnight Jazz Night',
    venue: 'Blue Note Hall',
    category: 'Music',
    description: 'An intimate evening of live acoustic jazz.',
    event_datetime: '2099-05-20T19:30:00Z',
    ticket_price: '45.00',
    total_seats: 100,
    available_seats: 25,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 2,
    event_code: 'SOLD-02',
    name: 'Sold Out Indie Gig',
    venue: 'Echo Club',
    category: 'Music',
    description: 'Completely booked show.',
    event_datetime: '2099-06-10T20:00:00Z',
    ticket_price: '30.00',
    total_seats: 50,
    available_seats: 0,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 3,
    event_code: 'PAST-03',
    name: 'Started Tech Meetup',
    venue: 'Innovation Hub',
    category: 'Technology',
    description: 'Already underway.',
    event_datetime: '2020-01-15T18:00:00Z',
    ticket_price: '15.00',
    total_seats: 80,
    available_seats: 12,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  },
]

describe('Phase 8 Event Browsing, Searching, Booking & Admin UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  it('lists upcoming events with required card fields and handles sold-out/started button states', async () => {
    setSession('user')
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: SAMPLE_EVENTS })

    renderAt('/dashboard')

    const jazzCard = await screen.findByRole('article', { name: 'Midnight Jazz Night' })
    expect(within(jazzCard).getByText('Music')).toBeInTheDocument()
    expect(within(jazzCard).getByText('Blue Note Hall')).toBeInTheDocument()
    expect(within(jazzCard).getByText('$45.00')).toBeInTheDocument()
    expect(within(jazzCard).getByText(/25 seats available/i)).toBeInTheDocument()
    expect(within(jazzCard).getByRole('button', { name: /^book$/i })).toBeEnabled()

    const soldOutCard = screen.getByRole('article', { name: 'Sold Out Indie Gig' })
    expect(within(soldOutCard).getByRole('button', { name: /sold out/i })).toBeDisabled()

    const startedCard = screen.getByRole('article', { name: 'Started Tech Meetup' })
    expect(within(startedCard).getByRole('button', { name: /event started/i })).toBeDisabled()
  })

  it('searches and filters events and clears filters back to full listing', async () => {
    const user = userEvent.setup()
    setSession('user')
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ data: SAMPLE_EVENTS })
      .mockResolvedValueOnce({ data: [SAMPLE_EVENTS[0]] })
      .mockResolvedValueOnce({ data: SAMPLE_EVENTS })

    renderAt('/dashboard')
    await screen.findByRole('article', { name: 'Midnight Jazz Night' })

    await user.type(screen.getByLabelText(/event name/i), 'Jazz')
    await user.type(screen.getByLabelText(/^venue$/i), 'Blue Note')
    await user.type(screen.getByLabelText(/^category$/i), 'Music')
    await user.type(screen.getByLabelText(/min price/i), '20')
    await user.type(screen.getByLabelText(/max price/i), '80')
    await user.type(screen.getByLabelText(/start date/i), '2099-05-01')
    await user.type(screen.getByLabelText(/end date/i), '2099-05-30')
    await user.click(screen.getByRole('button', { name: /^search$/i }))

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        '/api/events/search',
        expect.objectContaining({
          params: expect.objectContaining({
            name: 'Jazz',
            venue: 'Blue Note',
            category: 'Music',
            min_price: '20',
            max_price: '80',
          }),
        }),
      )
    })
    expect(screen.queryByRole('article', { name: 'Sold Out Indie Gig' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /clear filters/i }))
    await waitFor(() => {
      expect(getSpy).toHaveBeenLastCalledWith('/api/events')
    })
    expect(await screen.findByRole('article', { name: 'Sold Out Indie Gig' })).toBeInTheDocument()
  })

  it('opens event details modal, books tickets, and refreshes availability', async () => {
    const user = userEvent.setup()
    setSession('user')

    const updatedJazz: EventItem = { ...SAMPLE_EVENTS[0], available_seats: 22 }
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ data: [SAMPLE_EVENTS[0]] })
      .mockResolvedValueOnce({ data: [updatedJazz] })

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        id: 101,
        user_id: 10,
        event_id: 1,
        tickets: 3,
        total_price: '135.00',
        booked_at: '2026-12-11T08:00:00Z',
        status: 'confirmed',
      },
    })

    renderAt('/dashboard')
    const jazzCard = await screen.findByRole('article', { name: 'Midnight Jazz Night' })
    await user.click(within(jazzCard).getByRole('button', { name: /view details/i }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Code: JAZZ-01')).toBeInTheDocument()
    expect(
      within(dialog).getByText('An intimate evening of live acoustic jazz.'),
    ).toBeInTheDocument()

    const qtyInput = within(dialog).getByLabelText(/ticket quantity/i)
    await user.clear(qtyInput)
    await user.type(qtyInput, '3')
    await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/events/1/book', { tickets: 3 })
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Confirmed 3 ticket(s) for Midnight Jazz Night ($135.00).',
    )
    expect(within(dialog).getByText('22 / 100 seats')).toBeInTheDocument()
  })

  it('shows clear backend error message when booking fails', async () => {
    const user = userEvent.setup()
    setSession('user')
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: [SAMPLE_EVENTS[0]] })
    const conflictError = new axios.AxiosError(
      'Conflict',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 409,
        statusText: 'Conflict',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { detail: 'Only 25 seat(s) available.' },
      },
    )
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(conflictError)

    renderAt('/dashboard')
    const jazzCard = await screen.findByRole('article', { name: 'Midnight Jazz Night' })
    const qtyInput = within(jazzCard).getByLabelText(/tickets/i)
    await user.clear(qtyInput)
    await user.type(qtyInput, '40')
    await user.click(within(jazzCard).getByRole('button', { name: /^book$/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Only 25 seat(s) available.')
  })

  it('restricts admin controls from normal users', () => {
    setSession('user')
    renderAt('/admin')

    expect(screen.getByRole('alert')).toHaveTextContent(/access denied/i)
    expect(screen.queryByRole('button', { name: /add event/i })).not.toBeInTheDocument()
  })

  it('allows admin to add, edit, add seats, and delete events', async () => {
    const user = userEvent.setup()
    setSession('admin')

    const createdEvent: EventItem = {
      id: 50,
      event_code: 'SUM-2027',
      name: 'Cloud Summit',
      venue: 'Expo Hall',
      category: 'Technology',
      description: 'Annual summit',
      event_datetime: '2027-08-15T10:00:00Z',
      ticket_price: '99.00',
      total_seats: 200,
      available_seats: 200,
      created_at: '2026-12-11T08:00:00Z',
      updated_at: '2026-12-11T08:00:00Z',
    }
    const editedEvent: EventItem = { ...createdEvent, venue: 'Grand Expo Hall' }
    const expandedEvent: EventItem = {
      ...editedEvent,
      total_seats: 250,
      available_seats: 250,
    }

    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [createdEvent] })
      .mockResolvedValueOnce({ data: [editedEvent] })
      .mockResolvedValueOnce({ data: [expandedEvent] })
      .mockResolvedValueOnce({ data: [] })

    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({ data: createdEvent })
      .mockResolvedValueOnce({ data: expandedEvent })
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValueOnce({ data: editedEvent })
    const deleteSpy = vi.spyOn(apiClient, 'delete').mockResolvedValueOnce({ data: undefined })

    renderAt('/admin')
    await screen.findByText(/no upcoming events yet/i)

    // 1. Add event
    await user.click(screen.getByRole('button', { name: /add event/i }))
    const createDialog = screen.getByRole('dialog')
    await user.type(within(createDialog).getByLabelText(/event code/i), 'SUM-2027')
    await user.type(within(createDialog).getByLabelText(/category/i), 'Technology')
    await user.type(within(createDialog).getByLabelText(/event name/i), 'Cloud Summit')
    await user.type(within(createDialog).getByLabelText(/venue/i), 'Expo Hall')
    await user.type(within(createDialog).getByLabelText(/ticket price/i), '99.00')
    await user.type(within(createDialog).getByLabelText(/total seats/i), '200')
    await user.type(within(createDialog).getByLabelText(/date & time/i), '2027-08-15T10:00')
    await user.type(within(createDialog).getByLabelText(/description/i), 'Annual summit')
    await user.click(within(createDialog).getByRole('button', { name: /save event/i }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/api/events',
        expect.objectContaining({
          event_code: 'SUM-2027',
          name: 'Cloud Summit',
          venue: 'Expo Hall',
          category: 'Technology',
          ticket_price: '99.00',
          total_seats: 200,
        }),
      )
    })
    expect(await screen.findByText('Cloud Summit')).toBeInTheDocument()

    // 2. Edit event
    await user.click(screen.getByRole('button', { name: /^edit$/i }))
    const editDialog = screen.getByRole('dialog')
    const venueInput = within(editDialog).getByLabelText(/venue/i)
    await user.clear(venueInput)
    await user.type(venueInput, 'Grand Expo Hall')
    await user.click(within(editDialog).getByRole('button', { name: /update event/i }))

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith('/api/events/50', { venue: 'Grand Expo Hall' })
    })
    expect(await screen.findByText('Grand Expo Hall')).toBeInTheDocument()

    // 3. Add seats
    await user.click(screen.getByRole('button', { name: /add seats/i }))
    const seatsDialog = screen.getByRole('dialog')
    const seatsInput = within(seatsDialog).getByLabelText(/seats to add/i)
    await user.clear(seatsInput)
    await user.type(seatsInput, '50')
    await user.click(within(seatsDialog).getByRole('button', { name: /confirm add seats/i }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/events/50/add-seats', { seats: 50 })
    })
    expect(await screen.findByText('250 / 250')).toBeInTheDocument()

    // 4. Delete event with confirmation dialog
    await user.click(screen.getByRole('button', { name: /^delete$/i }))
    const confirmDialog = screen.getByRole('dialog')
    expect(within(confirmDialog).getByText(/confirm deletion/i)).toBeInTheDocument()
    await user.click(within(confirmDialog).getByRole('button', { name: /confirm delete/i }))

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/api/events/50')
    })
    expect(await screen.findByText(/no upcoming events yet/i)).toBeInTheDocument()
  })
})

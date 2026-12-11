import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios, { AxiosHeaders } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../App'
import { apiClient } from '../api/client'
import { AuthProvider } from '../context/AuthContext'
import { TOKEN_STORAGE_KEY, USER_STORAGE_KEY } from '../utils/token'

function encodeBase64Url(obj: object): string {
  const json = JSON.stringify(obj)
  return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function makeTestJwt(overrides: Partial<{ sub: string; role: string; exp: number }> = {}): string {
  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' })
  const payload = encodeBase64Url({
    sub: overrides.sub ?? '1',
    role: overrides.role ?? 'user',
    exp: overrides.exp ?? Math.floor(Date.now() / 1000) + 3600,
  })
  return `${header}.${payload}.test-signature`
}

function renderAppAt(initialEntries: string[]) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  )
}

describe('Phase 7 Frontend Authentication & Routing', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  it('validates registration form inputs before submitting', async () => {
    const user = userEvent.setup()
    const postSpy = vi.spyOn(apiClient, 'post')

    renderAppAt(['/register'])

    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByText(/full name is required/i)).toBeInTheDocument()
    expect(screen.getByText(/email address is required/i)).toBeInTheDocument()
    expect(screen.getByText(/password is required/i)).toBeInTheDocument()

    await user.type(screen.getByLabelText(/full name/i), 'Alex Rivera')
    await user.type(screen.getByLabelText(/email address/i), 'bad-email')
    await user.type(screen.getByLabelText(/^password$/i), 'short')
    await user.type(screen.getByLabelText(/confirm password/i), 'mismatch')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument()
    expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument()
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument()
    expect(postSpy).not.toHaveBeenCalled()
  })

  it('submits valid registration and redirects to login without storing password', async () => {
    const user = userEvent.setup()
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        id: 1,
        name: 'Alex Rivera',
        email: 'alex@example.com',
        role: 'user',
        created_at: '2026-12-11T08:00:00Z',
        updated_at: '2026-12-11T08:00:00Z',
      },
    })

    renderAppAt(['/register'])

    await user.type(screen.getByLabelText(/full name/i), 'Alex Rivera')
    await user.type(screen.getByLabelText(/email address/i), 'Alex@Example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass123!')
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument()
    })
    expect(postSpy).toHaveBeenCalledWith('/api/auth/register', {
      name: 'Alex Rivera',
      email: 'alex@example.com',
      password: 'StrongPass123!',
    })
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('validates login form inputs before calling API', async () => {
    const user = userEvent.setup()
    const postSpy = vi.spyOn(apiClient, 'post')

    renderAppAt(['/login'])

    await user.click(screen.getByRole('button', { name: /^sign in$/i }))

    expect(screen.getByText(/email address is required/i)).toBeInTheDocument()
    expect(screen.getByText(/password is required/i)).toBeInTheDocument()

    await user.type(screen.getByLabelText(/email address/i), 'not-valid')
    await user.click(screen.getByRole('button', { name: /^sign in$/i }))

    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument()
    expect(postSpy).not.toHaveBeenCalled()
  })

  it('logs in a user, stores JWT session safely, and renders dashboard', async () => {
    const user = userEvent.setup()
    const token = makeTestJwt({ sub: '7', role: 'user' })
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        access_token: token,
        token_type: 'bearer',
        user: {
          id: 7,
          name: 'Alex Rivera',
          email: 'alex@example.com',
          role: 'user',
          created_at: '2026-12-11T08:00:00Z',
          updated_at: '2026-12-11T08:00:00Z',
        },
      },
    })

    renderAppAt(['/login'])

    await user.type(screen.getByLabelText(/email address/i), 'alex@example.com')
    await user.type(screen.getByLabelText(/password/i), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: /^sign in$/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome, alex rivera/i })).toBeInTheDocument()
    })

    expect(postSpy).toHaveBeenCalledWith('/api/auth/login', {
      email: 'alex@example.com',
      password: 'StrongPass123!',
    })
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe(token)
    const storedUser = sessionStorage.getItem(USER_STORAGE_KEY) ?? ''
    expect(storedUser).toContain('alex@example.com')
    expect(storedUser).not.toContain('StrongPass123!')
  })

  it('displays clear error alert on invalid login credentials', async () => {
    const user = userEvent.setup()
    const axiosError = new axios.AxiosError(
      'Unauthorized',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { detail: 'Invalid email or password.' },
      },
    )
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(axiosError)

    renderAppAt(['/login'])

    await user.type(screen.getByLabelText(/email address/i), 'wrong@example.com')
    await user.type(screen.getByLabelText(/password/i), 'WrongPass!')
    await user.click(screen.getByRole('button', { name: /^sign in$/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Invalid email or password.')
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument()
  })

  it('redirects unauthenticated or expired-token requests from protected routes to login', () => {
    renderAppAt(['/dashboard'])
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument()

    // Expired JWT must be rejected and cleared
    const expiredJwt = makeTestJwt({ exp: Math.floor(Date.now() / 1000) - 60 })
    sessionStorage.setItem(TOKEN_STORAGE_KEY, expiredJwt)
    sessionStorage.setItem(
      USER_STORAGE_KEY,
      JSON.stringify({ id: 1, name: 'Expired', email: 'exp@example.com', role: 'user' }),
    )

    renderAppAt(['/dashboard'])
    expect(screen.getAllByRole('heading', { name: /sign in/i }).length).toBeGreaterThan(0)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('logs out the user and clears stored auth state', async () => {
    const user = userEvent.setup()
    const token = makeTestJwt({ sub: '2', role: 'user' })
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
    sessionStorage.setItem(
      USER_STORAGE_KEY,
      JSON.stringify({ id: 2, name: 'Jamie Lee', email: 'jamie@example.com', role: 'user' }),
    )

    renderAppAt(['/dashboard'])

    expect(screen.getByRole('heading', { name: /welcome, jamie lee/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /log out/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument()
    })
    expect(screen.getByRole('status')).toHaveTextContent('You have been signed out.')
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(USER_STORAGE_KEY)).toBeNull()
  })

  it('enforces role-based access control on admin routes', () => {
    const userToken = makeTestJwt({ sub: '3', role: 'user' })
    sessionStorage.setItem(TOKEN_STORAGE_KEY, userToken)
    sessionStorage.setItem(
      USER_STORAGE_KEY,
      JSON.stringify({ id: 3, name: 'Regular User', email: 'user@example.com', role: 'user' }),
    )

    const { unmount } = renderAppAt(['/admin'])
    expect(screen.getByRole('alert')).toHaveTextContent(/access denied/i)
    expect(screen.queryByRole('link', { name: /admin console/i })).not.toBeInTheDocument()
    unmount()

    const adminToken = makeTestJwt({ sub: '4', role: 'admin' })
    sessionStorage.setItem(TOKEN_STORAGE_KEY, adminToken)
    sessionStorage.setItem(
      USER_STORAGE_KEY,
      JSON.stringify({ id: 4, name: 'Admin User', email: 'admin@example.com', role: 'admin' }),
    )

    renderAppAt(['/admin'])
    expect(screen.getByRole('heading', { name: /admin console/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /admin console/i })).toBeInTheDocument()
  })

  it('renders not-found page for unknown routes', () => {
    renderAppAt(['/non-existent-route'])
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument()
  })
})

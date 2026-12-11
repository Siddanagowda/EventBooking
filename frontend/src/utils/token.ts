import type { AuthUser, UserRole } from '../types/auth'

/**
 * Security trade-off note:
 * Access tokens and minimal non-sensitive user display metadata (id, name, email, role)
 * are stored in `sessionStorage` rather than `localStorage` so sessions are scoped to
 * the browser tab and cleared automatically when the tab/browser closes. Passwords are
 * never stored. Client-side checks verify token structure and expiration before trusting
 * stored credentials, and Axios clears auth state immediately on HTTP 401 responses.
 * (In a cookie-enabled deployment, HttpOnly; Secure; SameSite cookies would further
 * protect tokens from XSS.)
 */
export const TOKEN_STORAGE_KEY = 'stagepass_access_token'
export const USER_STORAGE_KEY = 'stagepass_user'

interface JwtPayload {
  sub?: unknown
  role?: unknown
  exp?: unknown
}

function decodeBase64Url(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
  return atob(padded)
}

export function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) {
      return null
    }
    const decoded = decodeBase64Url(parts[1])
    return JSON.parse(decoded) as JwtPayload
  } catch {
    return null
  }
}

export function isValidRole(value: unknown): value is UserRole {
  return value === 'user' || value === 'admin'
}

export function isTokenValid(token: string, nowMs: number = Date.now()): boolean {
  const payload = decodeJwtPayload(token)
  if (!payload) {
    return false
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return false
  }
  if (payload.exp * 1000 <= nowMs) {
    return false
  }
  if (typeof payload.sub !== 'string' || payload.sub.trim() === '') {
    return false
  }
  return isValidRole(payload.role)
}

export function getStoredAccessToken(): string | null {
  const token = sessionStorage.getItem(TOKEN_STORAGE_KEY)
  if (!token || !isTokenValid(token)) {
    clearAuthSession()
    return null
  }
  return token
}

export function getStoredAuthSession(): { token: string; user: AuthUser } | null {
  const token = getStoredAccessToken()
  if (!token) {
    return null
  }

  const rawUser = sessionStorage.getItem(USER_STORAGE_KEY)
  if (!rawUser) {
    clearAuthSession()
    return null
  }

  try {
    const parsed = JSON.parse(rawUser) as Partial<AuthUser>
    if (
      typeof parsed.id === 'number' &&
      typeof parsed.name === 'string' &&
      typeof parsed.email === 'string' &&
      isValidRole(parsed.role)
    ) {
      return {
        token,
        user: {
          id: parsed.id,
          name: parsed.name,
          email: parsed.email,
          role: parsed.role,
        },
      }
    }
  } catch {
    // Fall through to clear malformed storage
  }

  clearAuthSession()
  return null
}

export function persistAuthSession(token: string, user: AuthUser): void {
  sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
  sessionStorage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    }),
  )
}

export function clearAuthSession(): void {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  sessionStorage.removeItem(USER_STORAGE_KEY)
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { loginUser, registerUser } from '../api/auth'
import { setUnauthorizedHandler } from '../api/client'
import type { ApiUser, AuthUser, LoginRequest, RegisterRequest } from '../types/auth'
import {
  clearAuthSession,
  getStoredAuthSession,
  isTokenValid,
  persistAuthSession,
} from '../utils/token'

export interface AuthContextValue {
  user: AuthUser | null
  token: string | null
  isAuthenticated: boolean
  authNotice: string | null
  clearAuthNotice: () => void
  login: (credentials: LoginRequest) => Promise<AuthUser>
  register: (payload: RegisterRequest) => Promise<ApiUser>
  logout: (notice?: string) => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<{ token: string; user: AuthUser } | null>(() =>
    getStoredAuthSession(),
  )
  const [authNotice, setAuthNotice] = useState<string | null>(null)

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null)
  }, [])

  const logout = useCallback((notice?: string) => {
    clearAuthSession()
    setSession(null)
    setAuthNotice(notice ?? null)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout('Your session has expired. Please sign in again.')
    })
    return () => {
      setUnauthorizedHandler(null)
    }
  }, [logout])

  const login = useCallback(async (credentials: LoginRequest): Promise<AuthUser> => {
    const data = await loginUser(credentials)
    if (!isTokenValid(data.access_token)) {
      throw new Error('Received an invalid or expired authentication token.')
    }
    const authUser: AuthUser = {
      id: data.user.id,
      name: data.user.name,
      email: data.user.email,
      role: data.user.role,
    }
    persistAuthSession(data.access_token, authUser)
    setSession({ token: data.access_token, user: authUser })
    setAuthNotice(null)
    return authUser
  }, [])

  const register = useCallback(async (payload: RegisterRequest): Promise<ApiUser> => {
    return registerUser(payload)
  }, [])

  const isAuthenticated = Boolean(session && isTokenValid(session.token))

  const value = useMemo<AuthContextValue>(
    () => ({
      user: isAuthenticated ? (session?.user ?? null) : null,
      token: isAuthenticated ? (session?.token ?? null) : null,
      isAuthenticated,
      authNotice,
      clearAuthNotice,
      login,
      register,
      logout,
    }),
    [isAuthenticated, session, authNotice, clearAuthNotice, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.')
  }
  return context
}

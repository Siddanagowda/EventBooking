import axios from 'axios'
import { getStoredAccessToken } from '../utils/token'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

type UnauthorizedCallback = () => void

let onUnauthorizedCallback: UnauthorizedCallback | null = null

export function setUnauthorizedHandler(handler: UnauthorizedCallback | null): void {
  onUnauthorizedCallback = handler
}

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  const isAuthEndpoint = config.url?.includes('/api/auth/')
  if (!isAuthEndpoint) {
    const token = getStoredAccessToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status
      const requestUrl = error.config?.url ?? ''
      const isAuthEndpoint = requestUrl.includes('/api/auth/')
      if (status === 401 && !isAuthEndpoint && onUnauthorizedCallback) {
        onUnauthorizedCallback()
      }
    }
    return Promise.reject(error)
  },
)

export function extractApiErrorMessage(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) {
    return fallback
  }
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: unknown }
    if (typeof first?.msg === 'string' && first.msg.trim()) {
      return first.msg
    }
  }
  return fallback
}

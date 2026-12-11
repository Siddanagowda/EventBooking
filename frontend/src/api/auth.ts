import type { ApiUser, LoginRequest, LoginResponse, RegisterRequest } from '../types/auth'
import { apiClient } from './client'

export async function registerUser(payload: RegisterRequest): Promise<ApiUser> {
  const response = await apiClient.post<ApiUser>('/api/auth/register', payload)
  return response.data
}

export async function loginUser(payload: LoginRequest): Promise<LoginResponse> {
  const response = await apiClient.post<LoginResponse>('/api/auth/login', payload)
  return response.data
}

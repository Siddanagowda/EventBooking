export type UserRole = 'user' | 'admin'

export interface AuthUser {
  id: number
  name: string
  email: string
  role: UserRole
}

export interface ApiUser extends AuthUser {
  created_at: string
  updated_at: string
}

export interface RegisterRequest {
  name: string
  email: string
  password: string
}

export interface LoginRequest {
  email: string
  password: string
}

export interface LoginResponse {
  access_token: string
  token_type: string
  user: ApiUser
}

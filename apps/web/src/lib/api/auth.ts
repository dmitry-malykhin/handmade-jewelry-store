import { apiClient } from './client'

// Refresh token is HttpOnly-cookie only (#702); the body carries the access token.
export interface AuthTokens {
  accessToken: string
}

// Register no longer auto-issues tokens — user must verify email first (#558).
// termsAccepted must be `true` — server rejects otherwise (GDPR Art. 7(1)).
export async function registerUser(
  email: string,
  password: string,
  termsAccepted: boolean,
): Promise<{ email: string }> {
  return apiClient<{ email: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, termsAccepted }),
  })
}

export async function verifyEmail(token: string): Promise<{ verified: true }> {
  return apiClient<{ verified: true }>('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  })
}

export async function resendVerificationEmail(email: string): Promise<void> {
  await apiClient<void>('/api/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export async function loginUser(email: string, password: string): Promise<AuthTokens> {
  return apiClient<AuthTokens>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function forgotPassword(email: string): Promise<void> {
  await apiClient<void>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await apiClient<void>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  })
}

// #704: the API identifies the session by the HttpOnly refresh cookie alone, so logout
// still works after the in-memory access token has expired or been lost on reload.
export async function logoutUser(): Promise<void> {
  await apiClient<void>('/api/auth/logout', { method: 'POST' })
}

// POST /auth/refresh: exchange the HttpOnly refresh cookie for a fresh access
// token. apiClient sends cookies by default (credentials: 'include'), so no
// Authorization header is needed. Used by AuthBootstrap on page load (#590) to
// restore in-memory accessToken after a refresh wipes the store.
export async function refreshAccessToken(): Promise<AuthTokens> {
  return apiClient<AuthTokens>('/api/auth/refresh', { method: 'POST' })
}

export async function changePassword(
  accessToken: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await apiClient<void>('/api/auth/change-password', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ currentPassword, newPassword }),
  })
}

export interface AuthenticatedUser {
  id: string
  email: string
  role: 'USER' | 'ADMIN'
  createdAt: string
}

export async function fetchCurrentUser(accessToken: string): Promise<AuthenticatedUser> {
  return apiClient<AuthenticatedUser>('/api/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

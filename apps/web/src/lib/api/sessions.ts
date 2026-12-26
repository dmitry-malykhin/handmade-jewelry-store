import { apiClient } from './client'

export interface ActiveSession {
  id: string
  userAgent: string | null
  ipPrefix: string | null
  signedInAt: string
  lastActiveAt: string
  isCurrent: boolean
}

export async function fetchActiveSessions(accessToken: string): Promise<ActiveSession[]> {
  return apiClient<ActiveSession[]>('/api/auth/sessions', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export async function revokeSession(accessToken: string, sessionId: string): Promise<void> {
  await apiClient<void>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export async function revokeOtherSessions(accessToken: string): Promise<void> {
  await apiClient<void>('/api/auth/sessions', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

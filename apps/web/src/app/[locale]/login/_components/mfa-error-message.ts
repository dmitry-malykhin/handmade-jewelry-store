import { ApiError } from '@/lib/api/client'

export type MfaErrorKind = 'invalidCode' | 'expired' | 'generic'

// The API answers 401 both for a wrong code and for an expired or unusable challenge;
// only the second one needs the user to start over from the password step.
export function classifyMfaError(error: unknown): MfaErrorKind {
  if (!(error instanceof ApiError) || error.status !== 401) return 'generic'
  return error.message.toLowerCase().includes('expired') ? 'expired' : 'invalidCode'
}

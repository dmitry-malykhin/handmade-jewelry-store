import {
  getUtf8ByteLength,
  PASSWORD_BREACHED_ERROR_CODE,
  PASSWORD_COMPLEXITY_PATTERN,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
} from '@jewelry/shared'
import { ApiError } from '@/lib/api/client'

export type PasswordRuleViolation = 'weak' | 'tooLong'

export function findPasswordRuleViolation(password: string): PasswordRuleViolation | null {
  if (password.length < PASSWORD_MIN_LENGTH) return 'weak'
  if (!PASSWORD_COMPLEXITY_PATTERN.test(password)) return 'weak'
  if (getUtf8ByteLength(password) > PASSWORD_MAX_BYTES) return 'tooLong'
  return null
}

export function isBreachedPasswordError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  const errorDetails = error.details
  return (
    typeof errorDetails === 'object' &&
    errorDetails !== null &&
    'errorCode' in errorDetails &&
    errorDetails.errorCode === PASSWORD_BREACHED_ERROR_CODE
  )
}

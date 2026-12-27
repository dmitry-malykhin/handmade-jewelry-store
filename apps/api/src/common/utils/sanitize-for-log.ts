import { maskEmailsInText } from './mask-email'

// Compared lower-cased and without separators, so refresh_token, refreshToken and
// Refresh-Token all match.
const REDACTED_KEY_FRAGMENTS = [
  'password',
  'token',
  'secret',
  'authorization',
  'cookie',
  'cardnumber',
  'cvv',
  'ssn',
  'apikey',
  'totp',
]

// Deep enough for any log payload we write; guards against cyclic or huge objects.
const MAX_SANITIZE_DEPTH = 6

function isRedactedKey(key: string): boolean {
  const normalizedKey = key.toLowerCase().replace(/[^a-z]/g, '')
  return REDACTED_KEY_FRAGMENTS.some((fragment) => normalizedKey.includes(fragment))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const prototype = Object.getPrototypeOf(value) as unknown
  return prototype === Object.prototype || prototype === null
}

function sanitizeLogValue(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return maskEmailsInText(value)
  if (depth >= MAX_SANITIZE_DEPTH) return value
  if (Array.isArray(value)) return value.map((element) => sanitizeLogValue(element, depth + 1))
  if (isPlainObject(value)) return sanitizeForLog(value, depth + 1)
  return value
}

// Returns a copy: secrets under sensitive keys become [REDACTED], e-mail addresses in any
// string become j***@example.com. Used by the Winston format, so it covers every log line.
export function sanitizeForLog(
  logFields: Record<string, unknown>,
  depth = 0,
): Record<string, unknown> {
  const sanitizedFields: Record<string, unknown> = {}
  for (const [fieldName, fieldValue] of Object.entries(logFields)) {
    sanitizedFields[fieldName] = isRedactedKey(fieldName)
      ? '[REDACTED]'
      : sanitizeLogValue(fieldValue, depth)
  }
  return sanitizedFields
}

import { describe, expect, it } from 'vitest'
import { isServiceUnavailableError, UPSTREAM_UNAVAILABLE_DIGEST } from '../service-unavailable'

describe('isServiceUnavailableError', () => {
  it('recognises a server error serialised with the upstream digest', () => {
    expect(isServiceUnavailableError({ digest: UPSTREAM_UNAVAILABLE_DIGEST })).toBe(true)
  })

  it.each([502, 503, 504])('recognises a client-side ApiError with status %i', (status) => {
    expect(isServiceUnavailableError({ status })).toBe(true)
  })

  it.each([
    ['a 404 response', { status: 404 }],
    ['a 500 response', { status: 500 }],
    ['a server error with another digest', { digest: '1234567890' }],
    ['a non-object', 'boom'],
    ['null', null],
  ])('ignores %s', (_label, candidateError) => {
    expect(isServiceUnavailableError(candidateError)).toBe(false)
  })
})

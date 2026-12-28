import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useIsSecretBearingPage } from '../useIsSecretBearingPage'

let mockPathname = '/en/checkout/confirmation/order-1'
let mockSearchParams: URLSearchParams | null = null

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useSearchParams: () => mockSearchParams,
}))

describe('useIsSecretBearingPage', () => {
  beforeEach(() => {
    mockPathname = '/en/checkout/confirmation/order-1'
    mockSearchParams = null
  })

  it('is true while the Stripe client secret is in the query (#838)', () => {
    mockSearchParams = new URLSearchParams(
      'payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_x&redirect_status=succeeded',
    )

    const { result } = renderHook(() => useIsSecretBearingPage())

    expect(result.current).toBe(true)
  })

  it('is false once the query has been scrubbed', () => {
    mockSearchParams = new URLSearchParams('redirect_status=succeeded')

    const { result } = renderHook(() => useIsSecretBearingPage())

    expect(result.current).toBe(false)
  })

  it('is true on a secret-bearing path even without a query', () => {
    mockPathname = '/en/reset-password'

    const { result } = renderHook(() => useIsSecretBearingPage())

    expect(result.current).toBe(true)
  })
})

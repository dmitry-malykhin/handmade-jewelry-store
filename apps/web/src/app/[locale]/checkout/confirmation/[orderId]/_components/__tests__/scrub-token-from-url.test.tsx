import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type * as NextNavigationModule from 'next/navigation'
import { render } from '@/test-utils'
import { ScrubTokenFromUrl } from '../scrub-token-from-url'

const CONFIRMATION_PATH = '/en/checkout/confirmation/order-1'

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigationModule>()),
  usePathname: () => CONFIRMATION_PATH,
}))

describe('ScrubTokenFromUrl (#838)', () => {
  let replaceStateSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    replaceStateSpy = vi.spyOn(window.history, 'replaceState')
  })

  afterEach(() => {
    replaceStateSpy.mockRestore()
    window.history.pushState(null, '', '/')
  })

  it('removes the Stripe client secret and keeps redirect_status', () => {
    window.history.pushState(
      null,
      '',
      `${CONFIRMATION_PATH}?payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_x&redirect_status=succeeded`,
    )

    render(<ScrubTokenFromUrl />)

    expect(replaceStateSpy).toHaveBeenCalledWith(
      null,
      '',
      `${CONFIRMATION_PATH}?redirect_status=succeeded`,
    )
  })

  it('removes the legacy guest token', () => {
    window.history.pushState(null, '', `${CONFIRMATION_PATH}?token=guest-order-token`)

    render(<ScrubTokenFromUrl />)

    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', CONFIRMATION_PATH)
  })

  it('leaves a clean URL alone', () => {
    window.history.pushState(null, '', `${CONFIRMATION_PATH}?redirect_status=succeeded`)

    render(<ScrubTokenFromUrl />)

    expect(replaceStateSpy).not.toHaveBeenCalled()
  })
})

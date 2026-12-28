import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@/test-utils'
import { SentryReplayConsentGate } from '@/components/analytics/sentry-replay-consent-gate'

let mockConsent = false
let mockIsSecretBearingPage = false
const mockAddIntegration = vi.fn()
const mockGetIntegrationByName = vi.fn()
const mockStopReplay = vi.fn()

vi.mock('@/store/cookie-consent.store', () => ({
  useAnalyticsConsent: () => mockConsent,
}))

vi.mock('@/hooks/useIsSecretBearingPage', () => ({
  useIsSecretBearingPage: () => mockIsSecretBearingPage,
}))

vi.mock('@sentry/nextjs', () => ({
  getClient: () => ({
    addIntegration: mockAddIntegration,
    getIntegrationByName: mockGetIntegrationByName,
  }),
  getReplay: () => ({ stop: mockStopReplay }),
  replayIntegration: (replayOptions: unknown) => ({ name: 'Replay', replayOptions }),
}))

describe('SentryReplayConsentGate (#822)', () => {
  beforeEach(() => {
    mockConsent = false
    mockIsSecretBearingPage = false
    mockAddIntegration.mockClear()
    mockGetIntegrationByName.mockReset()
    mockStopReplay.mockClear()
  })

  it('does not record before the visitor accepts analytics cookies', () => {
    render(<SentryReplayConsentGate />)

    expect(mockAddIntegration).not.toHaveBeenCalled()
  })

  it('adds session replay once analytics consent is given', () => {
    mockConsent = true
    render(<SentryReplayConsentGate />)

    expect(mockAddIntegration).toHaveBeenCalledWith(expect.objectContaining({ name: 'Replay' }))
  })

  it('does not add replay twice when it is already installed', () => {
    mockConsent = true
    mockGetIntegrationByName.mockReturnValue({ name: 'Replay' })
    render(<SentryReplayConsentGate />)

    expect(mockAddIntegration).not.toHaveBeenCalled()
  })

  it('waits on a token-bearing page even with consent', () => {
    mockConsent = true
    mockIsSecretBearingPage = true
    render(<SentryReplayConsentGate />)

    expect(mockAddIntegration).not.toHaveBeenCalled()
  })

  it('stops a running replay when consent is withdrawn', () => {
    const { rerender } = render(<SentryReplayConsentGate />)
    mockConsent = false
    rerender(<SentryReplayConsentGate />)

    expect(mockStopReplay).toHaveBeenCalled()
  })
})

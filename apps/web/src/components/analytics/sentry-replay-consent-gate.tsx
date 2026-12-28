'use client'

import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'
import { useIsSecretBearingPage } from '@/hooks/useIsSecretBearingPage'
import { useAnalyticsConsent } from '@/store/cookie-consent.store'

const SENTRY_REPLAY_INTEGRATION_NAME = 'Replay'

// Session replay records the page, so it waits for analytics consent like the other
// recorders, and it does not start on a page whose URL holds a token (#819). Text and
// inputs stay masked by the SDK defaults (#822).
export function SentryReplayConsentGate() {
  const hasAnalyticsConsent = useAnalyticsConsent()
  const isSecretBearingPage = useIsSecretBearingPage()

  useEffect(() => {
    const sentryClient = Sentry.getClient()
    if (!sentryClient) return

    if (hasAnalyticsConsent) {
      const isReplayInstalled = Boolean(
        sentryClient.getIntegrationByName(SENTRY_REPLAY_INTEGRATION_NAME),
      )
      if (!isReplayInstalled && !isSecretBearingPage) {
        sentryClient.addIntegration(
          Sentry.replayIntegration({
            mask: ['[type="password"]', '[data-sentry-mask]'],
            blockAllMedia: false,
          }),
        )
      }
      return
    }

    void Sentry.getReplay()?.stop()
  }, [hasAnalyticsConsent, isSecretBearingPage])

  return null
}

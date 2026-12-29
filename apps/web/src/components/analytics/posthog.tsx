'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useAnalyticsConsent } from '@/store/cookie-consent.store'
import { useAuthStore } from '@/store/auth.store'
import {
  decodeAuthUser,
  getInitialisedPostHog,
  loadPostHogSdk,
  registerInitialisedPostHog,
  sanitizePostHogEventUrls,
} from '@/lib/analytics/posthog'
import { buildAnalyticsPagePath, isSecretBearingPath } from '@/lib/analytics/analytics-url'

// Defines both halves the SDK checks for (rrweb.record + initSessionRecording), so
// session replay starts without a remote script fetch.
function loadBundledSessionRecorder(): Promise<unknown> {
  return import('posthog-js/dist/posthog-recorder')
}

interface PostHogAnalyticsProps {
  apiKey: string
  host?: string
}

// Strict GDPR: SDK is not initialised at all until the user accepts analytics
// cookies. On revocation we opt_out + reset so the prior identified profile
// cannot resurface if consent is later re-granted in the same session.
export function PostHogAnalytics({ apiKey, host }: PostHogAnalyticsProps) {
  const hasAnalyticsConsent = useAnalyticsConsent()
  const accessToken = useAuthStore((state) => state.accessToken)
  const pathname = usePathname()
  const searchParams = useSearchParams()
  // React state, not the SDK's __loaded flag — dependent effects must re-run when the
  // SDK finishes bootstrapping, otherwise the first pageview after consent is lost.
  const [isSdkLoaded, setIsSdkLoaded] = useState(false)

  // A first load on a token-bearing page would put that URL into the session replay;
  // initialising waits for the next, clean page instead (#819).
  const isSecretBearingPage = isSecretBearingPath(pathname)

  useEffect(() => {
    const initialisedPostHog = getInitialisedPostHog()
    if (isSecretBearingPage && !initialisedPostHog) return
    if (!hasAnalyticsConsent) {
      if (initialisedPostHog) {
        initialisedPostHog.opt_out_capturing()
        initialisedPostHog.reset()
        setIsSdkLoaded(false)
      }
      return
    }

    if (initialisedPostHog) {
      initialisedPostHog.opt_in_capturing()
      setIsSdkLoaded(true)
      return
    }

    let isEffectStale = false
    // #574: PostHog would otherwise download recorder.js from its CDN at runtime, code
    // we cannot pin with SRI. The recorder is our own lazy chunk instead (same origin,
    // fixed at build time, fetched only after consent), and external loading is off.
    void Promise.all([loadPostHogSdk(), loadBundledSessionRecorder()]).then(([posthog]) => {
      if (isEffectStale || posthog.__loaded) return
      posthog.init(apiKey, {
        api_host: host ?? 'https://us.i.posthog.com',
        capture_pageview: false,
        capture_pageleave: true,
        autocapture: false,
        disable_external_dependency_loading: true,
        session_recording: {
          maskAllInputs: true,
          maskInputOptions: { password: true, email: false },
        },
        persistence: 'localStorage',
        before_send: sanitizePostHogEventUrls,
        loaded: (loadedPostHog) => {
          if (process.env.NODE_ENV !== 'production') loadedPostHog.debug()
          registerInitialisedPostHog(posthog)
          setIsSdkLoaded(true)
        },
      })
    })
    return () => {
      isEffectStale = true
    }
  }, [hasAnalyticsConsent, apiKey, host, isSecretBearingPage])

  useEffect(() => {
    if (!isSdkLoaded) return
    getInitialisedPostHog()?.capture('$pageview', {
      $current_url: buildAnalyticsPagePath(pathname, searchParams),
    })
  }, [pathname, searchParams, isSdkLoaded])

  useEffect(() => {
    const initialisedPostHog = getInitialisedPostHog()
    if (!isSdkLoaded || !initialisedPostHog) return
    const user = decodeAuthUser(accessToken)
    if (user) {
      initialisedPostHog.identify(user.userId, { email: user.email, role: user.role })
    } else {
      initialisedPostHog.reset()
    }
  }, [accessToken, isSdkLoaded])

  return null
}

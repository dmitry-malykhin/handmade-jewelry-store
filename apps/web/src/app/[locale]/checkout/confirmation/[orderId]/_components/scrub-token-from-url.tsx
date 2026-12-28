'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import {
  hasSecretBearingQuery,
  removeSecretBearingQueryParams,
} from '@/lib/analytics/analytics-url'

// Strips the Stripe client secret and the legacy ?token= after the redirect, so they
// stay out of browser history, Referer and third-party tags. replaceState syncs
// useSearchParams, which lets the tags gated on useIsSecretBearingPage mount (#838).
export function ScrubTokenFromUrl() {
  const pathname = usePathname()

  useEffect(() => {
    const currentSearchParams = new URLSearchParams(window.location.search)
    if (!hasSecretBearingQuery(currentSearchParams)) return
    window.history.replaceState(
      null,
      '',
      pathname + removeSecretBearingQueryParams(currentSearchParams),
    )
  }, [pathname])

  return null
}

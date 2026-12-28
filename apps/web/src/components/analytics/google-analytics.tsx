'use client'

import Script from 'next/script'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import {
  buildAnalyticsPagePath,
  buildGtagBootstrapScript,
  sanitizeAnalyticsUrl,
} from '@/lib/analytics/analytics-url'
import { useAnalyticsConsent } from '@/store/cookie-consent.store'

interface GoogleAnalyticsProps {
  measurementId: string
  nonce?: string
}

/**
 * Loads GA4 script and tracks page views on route changes.
 * Only activates when the user has accepted analytics cookies.
 * send_page_view: false — we send page_view manually to capture SPA navigations.
 */
export function GoogleAnalytics({ measurementId, nonce }: GoogleAnalyticsProps) {
  const hasAnalyticsConsent = useAnalyticsConsent()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  useEffect(() => {
    if (!hasAnalyticsConsent) return

    const pagePath = buildAnalyticsPagePath(pathname, searchParams)
    window.gtag?.('config', measurementId, {
      page_path: pagePath,
      page_location: sanitizeAnalyticsUrl(window.location.origin + pagePath),
    })
  }, [pathname, searchParams, measurementId, hasAnalyticsConsent])

  if (!hasAnalyticsConsent) return null

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
        strategy="afterInteractive"
        nonce={nonce}
      />
      <Script id="google-analytics" strategy="afterInteractive" nonce={nonce}>
        {buildGtagBootstrapScript(measurementId)}
      </Script>
    </>
  )
}

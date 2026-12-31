'use client'

import * as Sentry from '@sentry/nextjs'
import Image from 'next/image'
import { useEffect } from 'react'
import { ERROR_ILLUSTRATION_SIZE, ERROR_ILLUSTRATION_URL } from '@/lib/brand-illustrations'

interface GlobalErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

// global-error.tsx replaces the root layout when an unhandled error occurs.
// It must include <html> and <body> tags because the normal layout is bypassed.
// Sentry captures the error here so crashes in the root layout are tracked.
//
// i18n EXEMPTION: strings are intentionally English-only. This boundary
// renders *before* the [locale] layout has set the request-locale context, so
// neither next-intl messages nor a locale param are available. Showing a
// generic English fallback is the industry norm for catastrophic-error pages
// and preferable to crashing the fallback itself trying to load translations.
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="en">
      <body
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          fontFamily: 'sans-serif',
          gap: '16px',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        <Image
          src={ERROR_ILLUSTRATION_URL}
          alt=""
          width={ERROR_ILLUSTRATION_SIZE.width}
          height={ERROR_ILLUSTRATION_SIZE.height}
          unoptimized
          aria-hidden="true"
          style={{ width: '224px', height: 'auto' }}
        />
        <h2 style={{ fontSize: '24px', fontWeight: 700 }}>Something went wrong</h2>
        <p style={{ color: '#666', maxWidth: '480px' }}>
          Our team has been notified. Please try again.
        </p>
        {error.digest && (
          <p style={{ fontSize: '12px', color: '#999' }}>Error ID: {error.digest}</p>
        )}
        <button
          onClick={reset}
          style={{
            padding: '10px 24px',
            background: '#111',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          Try again
        </button>
      </body>
    </html>
  )
}

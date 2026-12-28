import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { headers } from 'next/headers'
import { Suspense } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from '@/components/shared/theme-provider'
import { GoogleAnalytics } from '@/components/analytics/google-analytics'
import { FacebookPixel } from '@/components/analytics/facebook-pixel'
import { PinterestTag } from '@/components/analytics/pinterest-tag'
import { Klaviyo } from '@/components/analytics/klaviyo'
import { MicrosoftClarity } from '@/components/analytics/microsoft-clarity'
import { PostHogAnalytics } from '@/components/analytics/posthog'
import { SentryReplayConsentGate } from '@/components/analytics/sentry-replay-consent-gate'
import { getImageCdnOrigin } from '@/lib/config/image-cdn'
import { getSiteUrl } from '@/lib/config/site-url'
import { fontVariableClassNames } from './fonts'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
    shortcut: '/favicon-32x32.png',
  },
  manifest: '/site.webmanifest',
  openGraph: {
    type: 'website',
    siteName: 'Senichka',
    images: [
      { url: '/og-image.png', width: 1200, height: 630, alt: 'Senichka — Handmade Beaded Jewelry' },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/og-image.png'],
  },
  ...((process.env.NEXT_PUBLIC_GSC_VERIFICATION_ID ||
    process.env.NEXT_PUBLIC_PINTEREST_VERIFICATION_ID) && {
    verification: {
      ...(process.env.NEXT_PUBLIC_GSC_VERIFICATION_ID && {
        google: process.env.NEXT_PUBLIC_GSC_VERIFICATION_ID,
      }),
      ...(process.env.NEXT_PUBLIC_PINTEREST_VERIFICATION_ID && {
        other: { 'p:domain_verify': process.env.NEXT_PUBLIC_PINTEREST_VERIFICATION_ID },
      }),
    },
  }),
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAF7F6' },
    { media: '(prefers-color-scheme: dark)', color: '#1E1A19' },
  ],
}

// Page content lives under app/[locale]/ — this layout only handles <html>,
// fonts, theme, and analytics scripts. Locale comes from the x-next-intl-locale
// header so <html lang> is right without duplicating the layout.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const headersList = await headers()
  const locale = headersList.get('x-next-intl-locale') ?? 'en'
  // Middleware sets x-nonce; empty in dev (no CSP) or where middleware skips.
  const nonce = headersList.get('x-nonce') ?? ''
  const imageCdnOrigin = getImageCdnOrigin()

  return (
    <html lang={locale} suppressHydrationWarning className={fontVariableClassNames}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        {/* Do NOT wrap in an explicit <head> — it breaks Next's metadata
            hoisting from child segments (description ends up in <body>). */}
        {imageCdnOrigin && (
          <>
            <link rel="preconnect" href={imageCdnOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={imageCdnOrigin} />
          </>
        )}
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          storageKey="jewelry-theme"
          // next-themes injects an inline pre-hydration script; without the nonce
          // the strict-dynamic CSP blocks it and the saved theme flashes in late.
          nonce={nonce || undefined}
        >
          {children}
          <Toaster richColors position="top-right" />
          {/* Tags below read the URL through useSearchParams (#838), so each needs a Suspense boundary. */}
          <Suspense fallback={null}>
            <SentryReplayConsentGate />
          </Suspense>
          {process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID && (
            <Suspense fallback={null}>
              <GoogleAnalytics
                measurementId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}
                nonce={nonce}
              />
            </Suspense>
          )}
          {process.env.NEXT_PUBLIC_FB_PIXEL_ID && (
            <Suspense fallback={null}>
              <FacebookPixel pixelId={process.env.NEXT_PUBLIC_FB_PIXEL_ID} nonce={nonce} />
            </Suspense>
          )}
          {process.env.NEXT_PUBLIC_PINTEREST_TAG_ID && (
            <Suspense fallback={null}>
              <PinterestTag tagId={process.env.NEXT_PUBLIC_PINTEREST_TAG_ID} nonce={nonce} />
            </Suspense>
          )}
          {process.env.NEXT_PUBLIC_KLAVIYO_COMPANY_ID && (
            <Suspense fallback={null}>
              <Klaviyo companyId={process.env.NEXT_PUBLIC_KLAVIYO_COMPANY_ID} />
            </Suspense>
          )}
          {process.env.NEXT_PUBLIC_POSTHOG_KEY && (
            <Suspense fallback={null}>
              <PostHogAnalytics
                apiKey={process.env.NEXT_PUBLIC_POSTHOG_KEY}
                host={process.env.NEXT_PUBLIC_POSTHOG_HOST}
              />
            </Suspense>
          )}
          {process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID && (
            <Suspense fallback={null}>
              <MicrosoftClarity
                projectId={process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID}
                nonce={nonce}
              />
            </Suspense>
          )}
        </ThemeProvider>
      </body>
    </html>
  )
}

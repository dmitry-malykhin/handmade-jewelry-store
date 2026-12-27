import * as Sentry from '@sentry/nextjs'
import { resolveSentryRuntimeConfig } from '@jewelry/shared'

// The browser bundle only sees NEXT_PUBLIC_* values; Vercel exposes NEXT_PUBLIC_VERCEL_ENV.
// Release is injected at build time by withSentryConfig (git SHA), not set here (#758).
const sentryRuntimeConfig = resolveSentryRuntimeConfig({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  explicitEnvironment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
  vercelEnvironment: process.env.NEXT_PUBLIC_VERCEL_ENV,
  nodeEnvironment: process.env.NODE_ENV,
  isSendingInDevelopmentForced: process.env.NEXT_PUBLIC_SENTRY_SEND_IN_DEVELOPMENT === 'true',
  // 10% of deployed requests + 100% of error replays: stays within free-tier quota.
  deployedTracesSampleRate: 0.1,
})

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: sentryRuntimeConfig.environment,
  tracesSampleRate: sentryRuntimeConfig.tracesSampleRate,
  replaysOnErrorSampleRate: 1.0,
  replaysSessionSampleRate: 0.01,

  integrations: [
    Sentry.replayIntegration({
      // Other text stays visible — we need labels/navigation for debugging.
      mask: ['[type="password"]', '[data-sentry-mask]'],
      blockAllMedia: false,
    }),
  ],

  beforeSend(event, hint) {
    const error = hint.originalException

    // User navigated mid-request — not a bug.
    if (error instanceof Error && error.name === 'AbortError') {
      return null
    }

    // Browser extension throwing in user's page — not our code.
    const frames = event.exception?.values?.[0]?.stacktrace?.frames
    if (frames?.some((frame) => frame.filename?.includes('extension://'))) {
      return null
    }

    return event
  },

  enabled: sentryRuntimeConfig.enabled,
})

// Required for App Router client navigations to surface as Sentry transactions.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart

import * as Sentry from '@sentry/nextjs'
import { resolveSentryRuntimeConfig } from '@jewelry/shared'
import { isAlreadyReportedUpstreamError } from '@/lib/api/upstream'

export async function register() {
  // Release is injected at build time by withSentryConfig (git SHA), not set here (#758).
  const sentryRuntimeConfig = resolveSentryRuntimeConfig({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    explicitEnvironment:
      process.env.SENTRY_ENVIRONMENT ?? process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    vercelEnvironment: process.env.VERCEL_ENV,
    nodeEnvironment: process.env.NODE_ENV,
    isSendingInDevelopmentForced:
      process.env.SENTRY_SEND_IN_DEVELOPMENT === 'true' ||
      process.env.NEXT_PUBLIC_SENTRY_SEND_IN_DEVELOPMENT === 'true',
    // 5% on server: 5xx are always captured separately as errors.
    deployedTracesSampleRate: 0.05,
  })

  if (process.env.NEXT_RUNTIME === 'nodejs') {
    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: sentryRuntimeConfig.environment,
      tracesSampleRate: sentryRuntimeConfig.tracesSampleRate,
      enabled: sentryRuntimeConfig.enabled,
      beforeSend(event, hint) {
        return isAlreadyReportedUpstreamError(hint.originalException) ? null : event
      },
    })
  }

  if (process.env.NEXT_RUNTIME === 'edge') {
    // No profiling / replay on edge: the runtime doesn't support them.
    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: sentryRuntimeConfig.environment,
      tracesSampleRate: sentryRuntimeConfig.tracesSampleRate,
      enabled: sentryRuntimeConfig.enabled,
    })
  }
}

export const onRequestError = Sentry.captureRequestError

// MUST be the first import in main.ts — Sentry hooks async_hooks/diagnostics_channel
// before any other module loads. Otherwise early errors and traces are missed.
import * as Sentry from '@sentry/nestjs'
import { nodeProfilingIntegration } from '@sentry/profiling-node'
import { resolveSentryRuntimeConfig } from '@jewelry/shared'

// Release: the SDK reads SENTRY_RELEASE, which deploys set to the git SHA (#758).
const sentryRuntimeConfig = resolveSentryRuntimeConfig({
  dsn: process.env.SENTRY_DSN,
  explicitEnvironment: process.env.SENTRY_ENVIRONMENT,
  vercelEnvironment: undefined,
  nodeEnvironment: process.env.NODE_ENV,
  isSendingInDevelopmentForced: process.env.SENTRY_SEND_IN_DEVELOPMENT === 'true',
  // 10% of deployed requests: within free-tier quota.
  deployedTracesSampleRate: 0.1,
})

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: sentryRuntimeConfig.environment,
  integrations: [nodeProfilingIntegration(), Sentry.prismaIntegration()],
  tracesSampleRate: sentryRuntimeConfig.tracesSampleRate,
  profilesSampleRate: 0.05,
  enabled: sentryRuntimeConfig.enabled,
})

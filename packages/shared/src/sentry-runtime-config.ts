// One rule for every Sentry init (web client, web nodejs, web edge, API) (#758), so a new
// deploy target is one env var, not a code change.

export interface SentryRuntimeInput {
  dsn: string | undefined
  // SENTRY_ENVIRONMENT (server) / NEXT_PUBLIC_SENTRY_ENVIRONMENT (browser)
  explicitEnvironment: string | undefined
  // VERCEL_ENV / NEXT_PUBLIC_VERCEL_ENV: production, preview or development
  vercelEnvironment: string | undefined
  nodeEnvironment: string | undefined
  // SENTRY_SEND_IN_DEVELOPMENT=true: test the Sentry wiring locally on purpose
  isSendingInDevelopmentForced: boolean
  // Share of traces kept on deployed environments; development keeps every trace.
  deployedTracesSampleRate: number
}

export interface SentryRuntimeConfig {
  enabled: boolean
  environment: string
  tracesSampleRate: number
}

export const SENTRY_DEVELOPMENT_ENVIRONMENT = 'development'

function readNonEmpty(rawValue: string | undefined): string | undefined {
  const trimmedValue = rawValue?.trim()
  return trimmedValue ? trimmedValue : undefined
}

export function resolveSentryEnvironment(
  sentryInput: Pick<
    SentryRuntimeInput,
    'explicitEnvironment' | 'vercelEnvironment' | 'nodeEnvironment'
  >,
): string {
  return (
    readNonEmpty(sentryInput.explicitEnvironment) ??
    readNonEmpty(sentryInput.vercelEnvironment) ??
    (sentryInput.nodeEnvironment === 'production' ? 'production' : SENTRY_DEVELOPMENT_ENVIRONMENT)
  )
}

export function resolveSentryRuntimeConfig(sentryInput: SentryRuntimeInput): SentryRuntimeConfig {
  const environment = resolveSentryEnvironment(sentryInput)
  const isDevelopment = environment === SENTRY_DEVELOPMENT_ENVIRONMENT
  // A local run must never page the owner: on 2026-12-26 a dev server with the API stopped
  // produced an alert identical to a production outage (JEWELRY-WEB-1).
  const enabled =
    readNonEmpty(sentryInput.dsn) !== undefined &&
    (!isDevelopment || sentryInput.isSendingInDevelopmentForced)

  return {
    enabled,
    environment,
    tracesSampleRate: isDevelopment ? 1 : sentryInput.deployedTracesSampleRate,
  }
}

import {
  DEVELOPMENT_ENVIRONMENT,
  resolveDeploymentEnvironment,
  type DeploymentEnvironmentInput,
} from './deployment-environment'

// One rule for every Sentry init (web client, web nodejs, web edge, API) (#758).
export interface SentryRuntimeInput extends DeploymentEnvironmentInput {
  dsn: string | undefined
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

export function resolveSentryRuntimeConfig(sentryInput: SentryRuntimeInput): SentryRuntimeConfig {
  const environment = resolveDeploymentEnvironment(sentryInput)
  const isDevelopment = environment === DEVELOPMENT_ENVIRONMENT
  // A local run must never page the owner: on 2026-12-26 a dev server with the API stopped
  // produced an alert identical to a production outage (JEWELRY-WEB-1).
  const enabled =
    Boolean(sentryInput.dsn?.trim()) && (!isDevelopment || sentryInput.isSendingInDevelopmentForced)

  return {
    enabled,
    environment,
    tracesSampleRate: isDevelopment ? 1 : sentryInput.deployedTracesSampleRate,
  }
}

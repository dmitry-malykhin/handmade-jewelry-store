// One notion of "where is this running" for every outbound channel (Sentry, e-mail) (#758,
// #761), so a new deploy target is one env var, not a code change.

export const PRODUCTION_ENVIRONMENT = 'production'
export const DEVELOPMENT_ENVIRONMENT = 'development'

export interface DeploymentEnvironmentInput {
  // APP_ENVIRONMENT (server) / NEXT_PUBLIC_APP_ENVIRONMENT (browser)
  explicitEnvironment: string | undefined
  // VERCEL_ENV / NEXT_PUBLIC_VERCEL_ENV: production, preview or development
  vercelEnvironment: string | undefined
  nodeEnvironment: string | undefined
}

function readNonEmpty(rawValue: string | undefined): string | undefined {
  const trimmedValue = rawValue?.trim()
  return trimmedValue ? trimmedValue : undefined
}

export function resolveDeploymentEnvironment(environmentInput: DeploymentEnvironmentInput): string {
  return (
    readNonEmpty(environmentInput.explicitEnvironment) ??
    readNonEmpty(environmentInput.vercelEnvironment) ??
    (environmentInput.nodeEnvironment === PRODUCTION_ENVIRONMENT
      ? PRODUCTION_ENVIRONMENT
      : DEVELOPMENT_ENVIRONMENT)
  )
}

import { PRODUCTION_ENVIRONMENT, resolveDeploymentEnvironment } from '@jewelry/shared'
import { getFrontendUrl } from './urls'

// Vercel PR previews are served from `senichka-web-git-<branch>-<team>.vercel.app`
// or `senichka-web-<hash>.vercel.app` (docs/runbooks/vercel-setup.md) — scoped to
// this project's prefix, not every `*.vercel.app` origin.
const VERCEL_PREVIEW_ORIGIN_PATTERN = /^https:\/\/senichka-web(-[\w-]+)?\.vercel\.app$/

// #542: a single hardcoded FRONTEND_URL origin rejects every Vercel PR-preview
// deploy and any staging domain, pushing engineers toward `origin: '*'` which
// breaks credentialed cookies. Echo the request Origin back only when it
// matches the production frontend, the optional staging URL, or the Vercel
// preview pattern — never a wildcard.
export function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return true // same-origin / server-to-server requests send no Origin header

  if (origin === getFrontendUrl()) return true

  const stagingUrl = process.env.FRONTEND_URL_STAGING
  if (stagingUrl && origin === stagingUrl) return true

  // Any Vercel account can deploy a project whose name starts with "senichka-web", so the
  // preview pattern is a dev/staging convenience only; production trusts exact origins (#821).
  const deploymentEnvironment = resolveDeploymentEnvironment({
    explicitEnvironment: process.env.APP_ENVIRONMENT,
    vercelEnvironment: undefined,
    nodeEnvironment: process.env.NODE_ENV,
  })
  if (deploymentEnvironment === PRODUCTION_ENVIRONMENT) return false

  return VERCEL_PREVIEW_ORIGIN_PATTERN.test(origin)
}

import type { NestExpressApplication } from '@nestjs/platform-express'
import helmet from 'helmet'

// 180 days. Short enough to back out of HTTPS on a hostname by mistake, long enough for
// browsers to remember it between visits. No includeSubDomains: the API host does not
// own the apex domain's other subdomains.
const HSTS_MAX_AGE_SECONDS = 180 * 24 * 60 * 60

// The API only returns JSON and files, never HTML, so the strictest policy fits: a
// response opened directly in a browser cannot load anything or be framed (#769).
export function configureSecurityHeaders(
  app: NestExpressApplication,
  isProduction = process.env.NODE_ENV === 'production',
): void {
  app.disable('x-powered-by')
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      // Fly.io and localhost both answer on plain HTTP; only production is HTTPS-only.
      strictTransportSecurity: isProduction
        ? { maxAge: HSTS_MAX_AGE_SECONDS, includeSubDomains: false }
        : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  )
}

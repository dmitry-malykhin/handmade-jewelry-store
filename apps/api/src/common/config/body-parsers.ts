import type { NestExpressApplication } from '@nestjs/platform-express'

// One JSON parser for regular API calls and for browser CSP reports, which arrive as
// `application/csp-report` (report-uri) or `application/reports+json` (Reporting API).
//
// It must be a single parser registered through useBodyParser: Nest skips its default
// JSON parser when a middleware named `jsonParser` is already mounted, so a separate
// CSP-only express.json() silently stopped parsing every application/json body (#730).
// useBodyParser also keeps req.rawBody (NestFactory rawBody: true) for Stripe webhooks.
export const JSON_BODY_CONTENT_TYPES = [
  'application/json',
  'application/csp-report',
  'application/reports+json',
]

export function configureBodyParsers(app: NestExpressApplication): void {
  app.useBodyParser('json', { type: JSON_BODY_CONTENT_TYPES })
}

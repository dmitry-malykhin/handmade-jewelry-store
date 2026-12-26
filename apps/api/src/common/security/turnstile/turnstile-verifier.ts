import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as Sentry from '@sentry/nestjs'

export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
// Cloudflare answers in well under a second; past this we treat it as down rather
// than keep a visitor's form submission hanging.
const SITEVERIFY_TIMEOUT_MS = 5000

export type TurnstileVerdict = 'passed' | 'failed' | 'skipped'

interface SiteverifyResponse {
  success: boolean
  action?: string
  'error-codes'?: string[]
}

@Injectable()
export class TurnstileVerifier {
  private readonly logger = new Logger(TurnstileVerifier.name)

  constructor(private readonly configService: ConfigService) {}

  // #577: without TURNSTILE_SECRET_KEY the check is off, so local dev, CI and a deploy
  // that has not registered a widget yet keep working on honeypot + rate limit alone.
  async verifyToken(params: {
    token: string | undefined
    expectedAction: string
    remoteIp: string | undefined
  }): Promise<TurnstileVerdict> {
    const secretKey = this.configService.get<string>('TURNSTILE_SECRET_KEY')
    if (!secretKey) return 'skipped'
    if (!params.token) return 'failed'

    const requestBody = new URLSearchParams({ secret: secretKey, response: params.token })
    if (params.remoteIp) requestBody.set('remoteip', params.remoteIp)

    let siteverifyResult: SiteverifyResponse
    try {
      const response = await fetch(TURNSTILE_SITEVERIFY_URL, {
        method: 'POST',
        body: requestBody,
        signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
      })
      if (!response.ok) return this.skipBecauseCloudflareIsUnavailable(`HTTP ${response.status}`)
      siteverifyResult = (await response.json()) as SiteverifyResponse
    } catch (error) {
      // A timeout is a DOMException, which is not always an Error instance.
      const errorName = (error as { name?: unknown } | null)?.name
      return this.skipBecauseCloudflareIsUnavailable(
        typeof errorName === 'string' ? errorName : 'unknown error',
      )
    }

    if (!siteverifyResult.success) {
      this.logger.warn({
        msg: 'turnstile.rejected',
        errorCodes: siteverifyResult['error-codes'] ?? [],
      })
      return 'failed'
    }
    // A token solved on another widget of the same site key must not unlock this form.
    if (siteverifyResult.action && siteverifyResult.action !== params.expectedAction) {
      this.logger.warn({ msg: 'turnstile.action_mismatch', action: siteverifyResult.action })
      return 'failed'
    }
    return 'passed'
  }

  // Fail open (#577): a Cloudflare outage must not block real customers; honeypot and
  // the per-IP rate limit still apply to this request.
  private skipBecauseCloudflareIsUnavailable(reason: string): TurnstileVerdict {
    this.logger.warn({ msg: 'turnstile.unavailable', reason })
    Sentry.captureMessage('Turnstile siteverify unavailable, request allowed without CAPTCHA', {
      level: 'warning',
      tags: { 'turnstile.event': 'unavailable' },
      extra: { reason },
    })
    return 'skipped'
  }
}

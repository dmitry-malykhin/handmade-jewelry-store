import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import { TurnstileVerifier } from './turnstile-verifier'

const TURNSTILE_ACTION_METADATA_KEY = 'turnstileAction'

// The action is set on the widget too; Cloudflare echoes it back so a token is bound
// to the form it was solved for.
export const RequireTurnstile = (action: string) =>
  SetMetadata(TURNSTILE_ACTION_METADATA_KEY, action)

@Injectable()
export class TurnstileGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly turnstileVerifier: TurnstileVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const expectedAction = this.reflector.get<string | undefined>(
      TURNSTILE_ACTION_METADATA_KEY,
      context.getHandler(),
    )
    if (!expectedAction) return true

    const request = context.switchToHttp().getRequest<Request>()
    const requestBody = request.body as { turnstileToken?: unknown } | undefined
    const token =
      typeof requestBody?.turnstileToken === 'string' ? requestBody.turnstileToken : undefined

    const verdict = await this.turnstileVerifier.verifyToken({
      token,
      expectedAction,
      remoteIp: request.ip,
    })
    // 403, not 401: the visitor is not unauthenticated, the request itself was refused.
    if (verdict === 'failed') throw new ForbiddenException('CAPTCHA verification failed')
    return true
  }
}

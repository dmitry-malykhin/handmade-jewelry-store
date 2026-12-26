import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import type { Request } from 'express'
import { isAllowedCorsOrigin } from '../../common/config/cors'

// #711: SameSite=Lax + CORS already block most cross-site use of the refresh
// cookie; this is the OWASP "verify origin with standard headers" layer on top.
// A request with neither Origin nor Referer is let through: browsers always send
// one of them on cross-site POSTs, so their absence means a server-to-server call.
export function readRequestSourceOrigin(request: Request): string | null | undefined {
  const originHeader = request.headers.origin
  if (originHeader) return originHeader

  const refererHeader = request.headers.referer
  if (!refererHeader) return undefined
  try {
    return new URL(refererHeader).origin
  } catch {
    return null
  }
}

@Injectable()
export class TrustedOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>()
    const sourceOrigin = readRequestSourceOrigin(request)
    if (sourceOrigin === undefined) return true
    if (sourceOrigin !== null && isAllowedCorsOrigin(sourceOrigin)) return true
    throw new ForbiddenException('Request origin is not allowed')
  }
}

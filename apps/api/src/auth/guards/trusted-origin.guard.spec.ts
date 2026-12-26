import { ExecutionContext, ForbiddenException } from '@nestjs/common'
import type { Request } from 'express'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'
import { TrustedOriginGuard } from './trusted-origin.guard'

const ORIGINAL_FRONTEND_URL = process.env.FRONTEND_URL
const STOREFRONT_ORIGIN = 'https://senichka.com'

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/auth')
  await $allureSubSuite('trusted-origin.guard')
  await $allureSeverity('critical')
})

function buildContextWithHeaders(headers: Request['headers']): ExecutionContext {
  const request = { headers } as Request
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext
}

describe('TrustedOriginGuard', () => {
  const trustedOriginGuard = new TrustedOriginGuard()

  beforeEach(() => {
    process.env.FRONTEND_URL = STOREFRONT_ORIGIN
  })

  afterEach(() => {
    if (ORIGINAL_FRONTEND_URL === undefined) delete process.env.FRONTEND_URL
    else process.env.FRONTEND_URL = ORIGINAL_FRONTEND_URL
  })

  it('allows a request whose Origin is the storefront', () => {
    const context = buildContextWithHeaders({ origin: STOREFRONT_ORIGIN })
    expect(trustedOriginGuard.canActivate(context)).toBe(true)
  })

  it('rejects a request whose Origin is a foreign site', () => {
    const context = buildContextWithHeaders({ origin: 'https://evil.example.com' })
    expect(() => trustedOriginGuard.canActivate(context)).toThrow(ForbiddenException)
  })

  it('rejects the opaque "null" Origin sent by sandboxed frames and cross-site redirects', () => {
    const context = buildContextWithHeaders({ origin: 'null' })
    expect(() => trustedOriginGuard.canActivate(context)).toThrow(ForbiddenException)
  })

  it('checks Origin first even when Referer points at the storefront', () => {
    const context = buildContextWithHeaders({
      origin: 'https://evil.example.com',
      referer: `${STOREFRONT_ORIGIN}/en/login`,
    })
    expect(() => trustedOriginGuard.canActivate(context)).toThrow(ForbiddenException)
  })

  it('falls back to the Referer origin when Origin is missing', () => {
    const context = buildContextWithHeaders({ referer: `${STOREFRONT_ORIGIN}/en/account` })
    expect(trustedOriginGuard.canActivate(context)).toBe(true)
  })

  it('rejects a foreign Referer when Origin is missing', () => {
    const context = buildContextWithHeaders({ referer: 'https://evil.example.com/page' })
    expect(() => trustedOriginGuard.canActivate(context)).toThrow(ForbiddenException)
  })

  it('rejects a Referer that is not a valid URL', () => {
    const context = buildContextWithHeaders({ referer: 'not a url' })
    expect(() => trustedOriginGuard.canActivate(context)).toThrow(ForbiddenException)
  })

  it('allows a server-to-server request that sends neither Origin nor Referer', () => {
    const context = buildContextWithHeaders({})
    expect(trustedOriginGuard.canActivate(context)).toBe(true)
  })
})

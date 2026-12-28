import { isAllowedCorsOrigin } from './cors'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const ORIGINAL_FRONTEND_URL = process.env.FRONTEND_URL
const ORIGINAL_FRONTEND_URL_STAGING = process.env.FRONTEND_URL_STAGING

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/common/config')
  await $allureSubSuite('cors')
  await $allureSeverity('normal')
})

describe('isAllowedCorsOrigin', () => {
  afterEach(() => {
    if (ORIGINAL_FRONTEND_URL === undefined) delete process.env.FRONTEND_URL
    else process.env.FRONTEND_URL = ORIGINAL_FRONTEND_URL
    if (ORIGINAL_FRONTEND_URL_STAGING === undefined) delete process.env.FRONTEND_URL_STAGING
    else process.env.FRONTEND_URL_STAGING = ORIGINAL_FRONTEND_URL_STAGING
  })

  it('allows requests with no Origin header (same-origin, server-to-server)', () => {
    expect(isAllowedCorsOrigin(undefined)).toBe(true)
  })

  it('allows the exact FRONTEND_URL origin', () => {
    process.env.FRONTEND_URL = 'https://senichka.com'
    expect(isAllowedCorsOrigin('https://senichka.com')).toBe(true)
  })

  it('rejects an origin that does not match FRONTEND_URL, staging, or the preview pattern', () => {
    process.env.FRONTEND_URL = 'https://senichka.com'
    expect(isAllowedCorsOrigin('https://evil.example.com')).toBe(false)
  })

  it('allows FRONTEND_URL_STAGING when set', () => {
    process.env.FRONTEND_URL = 'https://senichka.com'
    process.env.FRONTEND_URL_STAGING = 'https://staging.senichka.com'
    expect(isAllowedCorsOrigin('https://staging.senichka.com')).toBe(true)
  })

  it('rejects the staging origin when FRONTEND_URL_STAGING is not set', () => {
    process.env.FRONTEND_URL = 'https://senichka.com'
    delete process.env.FRONTEND_URL_STAGING
    expect(isAllowedCorsOrigin('https://staging.senichka.com')).toBe(false)
  })

  it('allows a Vercel PR-preview origin matching the project prefix', () => {
    process.env.FRONTEND_URL = 'https://senichka.com'
    expect(isAllowedCorsOrigin('https://senichka-web-git-feature-x-myteam.vercel.app')).toBe(true)
    expect(isAllowedCorsOrigin('https://senichka-web-abc123.vercel.app')).toBe(true)
  })

  it('rejects every Vercel preview origin in production, where anyone could claim the prefix (#821)', () => {
    const originalNodeEnvironment = process.env.NODE_ENV
    const originalAppEnvironment = process.env.APP_ENVIRONMENT
    process.env.FRONTEND_URL = 'https://senichka.com'
    process.env.NODE_ENV = 'production'
    delete process.env.APP_ENVIRONMENT
    try {
      expect(isAllowedCorsOrigin('https://senichka-web-attacker.vercel.app')).toBe(false)
      expect(isAllowedCorsOrigin('https://senichka.com')).toBe(true)
    } finally {
      process.env.NODE_ENV = originalNodeEnvironment
      if (originalAppEnvironment === undefined) delete process.env.APP_ENVIRONMENT
      else process.env.APP_ENVIRONMENT = originalAppEnvironment
    }
  })

  it('rejects a Vercel origin that does not match this project prefix', () => {
    process.env.FRONTEND_URL = 'https://senichka.com'
    expect(isAllowedCorsOrigin('https://some-other-app.vercel.app')).toBe(false)
  })
})

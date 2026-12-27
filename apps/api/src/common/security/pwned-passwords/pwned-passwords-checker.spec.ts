import { createHash } from 'node:crypto'
import type { ConfigService } from '@nestjs/config'
import { PWNED_PASSWORDS_RANGE_URL, PwnedPasswordsChecker } from './pwned-passwords-checker'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const BREACHED_PASSWORD = 'Password123'
const breachedPasswordSha1 = createHash('sha1')
  .update(BREACHED_PASSWORD)
  .digest('hex')
  .toUpperCase()
const breachedSha1Prefix = breachedPasswordSha1.slice(0, 5)
const breachedSha1Suffix = breachedPasswordSha1.slice(5)

function buildChecker(checkSetting?: string): PwnedPasswordsChecker {
  const configService = { get: jest.fn(() => checkSetting) } as unknown as ConfigService
  return new PwnedPasswordsChecker(configService)
}

function mockRangeResponse(rangeBody: string, status = 200) {
  return jest.spyOn(global, 'fetch').mockResolvedValue(new Response(rangeBody, { status }))
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/common/security')
  await $allureSubSuite('pwned-passwords-checker')
  await $allureSeverity('critical')
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('PwnedPasswordsChecker', () => {
  it('sends only the 5-character SHA-1 prefix, with padding requested', async () => {
    const fetchSpy = mockRangeResponse('')

    await buildChecker().isPasswordBreached(BREACHED_PASSWORD)

    const [requestedUrl, requestInit] = fetchSpy.mock.calls[0] ?? []
    expect(requestedUrl).toBe(`${PWNED_PASSWORDS_RANGE_URL}${breachedSha1Prefix}`)
    expect(String(requestedUrl)).not.toContain(breachedSha1Suffix)
    expect((requestInit?.headers as Record<string, string>)['Add-Padding']).toBe('true')
  })

  it('reports a password whose suffix is in the range with a positive count', async () => {
    mockRangeResponse(`0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n${breachedSha1Suffix}:52579\r\n`)
    expect(await buildChecker().isPasswordBreached(BREACHED_PASSWORD)).toBe(true)
  })

  it('ignores a padding line for the same suffix with a count of 0', async () => {
    mockRangeResponse(`${breachedSha1Suffix}:0\r\n`)
    expect(await buildChecker().isPasswordBreached(BREACHED_PASSWORD)).toBe(false)
  })

  it('accepts a password whose suffix is not in the range', async () => {
    mockRangeResponse('0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n')
    expect(await buildChecker().isPasswordBreached(BREACHED_PASSWORD)).toBe(false)
  })

  it('fails open when the service answers with an error status', async () => {
    mockRangeResponse('busy', 503)
    expect(await buildChecker().isPasswordBreached(BREACHED_PASSWORD)).toBe(false)
  })

  it('fails open on a timeout', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))
    expect(await buildChecker().isPasswordBreached(BREACHED_PASSWORD)).toBe(false)
  })

  it('makes no request when PWNED_PASSWORDS_CHECK is off', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch')
    expect(await buildChecker('off').isPasswordBreached(BREACHED_PASSWORD)).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

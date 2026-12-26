import type { ConfigService } from '@nestjs/config'
import * as Sentry from '@sentry/nestjs'
import { TURNSTILE_SITEVERIFY_URL, TurnstileVerifier } from './turnstile-verifier'

jest.mock('@sentry/nestjs', () => ({ captureMessage: jest.fn() }))

const TURNSTILE_SECRET_KEY = 'turnstile-secret-for-tests'

function buildVerifier(secretKey: string | undefined = TURNSTILE_SECRET_KEY): TurnstileVerifier {
  const configService = { get: () => secretKey } as unknown as ConfigService
  return new TurnstileVerifier(configService)
}

function mockSiteverifyAnswer(siteverifyBody: object, status = 200) {
  return jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(new Response(JSON.stringify(siteverifyBody), { status }))
}

const CONTACT_CHECK = { token: 'solved-token', expectedAction: 'contact', remoteIp: '203.0.113.7' }

describe('TurnstileVerifier (#577)', () => {
  afterEach(() => jest.restoreAllMocks())

  it('skips the check when no secret key is configured', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch')

    await expect(buildVerifier('').verifyToken(CONTACT_CHECK)).resolves.toBe('skipped')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('fails a request without a token without calling Cloudflare', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch')

    await expect(buildVerifier().verifyToken({ ...CONTACT_CHECK, token: undefined })).resolves.toBe(
      'failed',
    )
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('passes a token Cloudflare accepts, sending secret, token and visitor IP', async () => {
    const fetchSpy = mockSiteverifyAnswer({ success: true, action: 'contact' })

    await expect(buildVerifier().verifyToken(CONTACT_CHECK)).resolves.toBe('passed')

    const [siteverifyUrl, siteverifyRequest] = fetchSpy.mock.calls[0] ?? []
    expect(siteverifyUrl).toBe(TURNSTILE_SITEVERIFY_URL)
    const sentForm = siteverifyRequest?.body as URLSearchParams
    expect(sentForm.get('secret')).toBe(TURNSTILE_SECRET_KEY)
    expect(sentForm.get('response')).toBe('solved-token')
    expect(sentForm.get('remoteip')).toBe('203.0.113.7')
  })

  it('fails a token Cloudflare rejects', async () => {
    mockSiteverifyAnswer({ success: false, 'error-codes': ['invalid-input-response'] })

    await expect(buildVerifier().verifyToken(CONTACT_CHECK)).resolves.toBe('failed')
  })

  it('fails a token solved on a widget with a different action', async () => {
    mockSiteverifyAnswer({ success: true, action: 'newsletter' })

    await expect(buildVerifier().verifyToken(CONTACT_CHECK)).resolves.toBe('failed')
  })

  it('lets the request through and warns Sentry when Cloudflare answers 5xx', async () => {
    mockSiteverifyAnswer({}, 503)

    await expect(buildVerifier().verifyToken(CONTACT_CHECK)).resolves.toBe('skipped')
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      expect.stringContaining('unavailable'),
      expect.objectContaining({ level: 'warning', extra: { reason: 'HTTP 503' } }),
    )
  })

  it('lets the request through when Cloudflare cannot be reached in time', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new DOMException('The operation timed out', 'TimeoutError'))

    await expect(buildVerifier().verifyToken(CONTACT_CHECK)).resolves.toBe('skipped')
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ extra: { reason: 'TimeoutError' } }),
    )
  })
})

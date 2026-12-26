import { INestApplication, ValidationPipe } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import * as request from 'supertest'
import { TurnstileGuard } from '../../common/security/turnstile/turnstile.guard'
import {
  TURNSTILE_SITEVERIFY_URL,
  TurnstileVerifier,
} from '../../common/security/turnstile/turnstile-verifier'
import { ContactController } from '../contact.controller'
import { ContactService } from '../contact.service'

jest.mock('@sentry/nestjs', () => ({ captureMessage: jest.fn() }))

const VALID_CONTACT_MESSAGE = {
  name: 'Maria',
  email: 'maria@example.com',
  subject: 'Custom bracelet',
  message: 'Could you make this bracelet in blue?',
}

const mockContactService = { sendMessage: jest.fn().mockResolvedValue(undefined) }

describe('POST /contact with Turnstile (#577)', () => {
  let app: INestApplication
  let siteverifyAnswer: { status: number; body: object }
  let siteverifyCallCount: number
  let configuredSecretKey: string | undefined

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ContactController],
      providers: [
        TurnstileVerifier,
        TurnstileGuard,
        { provide: ContactService, useValue: mockContactService },
        { provide: ConfigService, useValue: { get: () => configuredSecretKey } },
      ],
    }).compile()

    app = moduleRef.createNestApplication()
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(() => {
    jest.clearAllMocks()
    configuredSecretKey = 'turnstile-secret-for-tests'
    siteverifyAnswer = { status: 200, body: { success: true, action: 'contact' } }
    siteverifyCallCount = 0
    const realFetch = global.fetch
    // Only Cloudflare is faked; supertest's own HTTP traffic does not go through fetch.
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) !== TURNSTILE_SITEVERIFY_URL) return realFetch(input, init)
      siteverifyCallCount += 1
      return new Response(JSON.stringify(siteverifyAnswer.body), {
        status: siteverifyAnswer.status,
      })
    })
  })

  afterEach(() => jest.restoreAllMocks())

  it('delivers the message when Cloudflare accepts the token', async () => {
    await request(app.getHttpServer())
      .post('/contact')
      .send({ ...VALID_CONTACT_MESSAGE, turnstileToken: 'solved-token' })
      .expect(204)

    expect(siteverifyCallCount).toBe(1)
    expect(mockContactService.sendMessage).toHaveBeenCalledTimes(1)
  })

  it('answers 403 and sends nothing when Cloudflare rejects the token', async () => {
    siteverifyAnswer = { status: 200, body: { success: false, 'error-codes': ['invalid'] } }

    await request(app.getHttpServer())
      .post('/contact')
      .send({ ...VALID_CONTACT_MESSAGE, turnstileToken: 'forged-token' })
      .expect(403)

    expect(mockContactService.sendMessage).not.toHaveBeenCalled()
  })

  it('answers 403 when the token is missing', async () => {
    await request(app.getHttpServer()).post('/contact').send(VALID_CONTACT_MESSAGE).expect(403)

    expect(siteverifyCallCount).toBe(0)
    expect(mockContactService.sendMessage).not.toHaveBeenCalled()
  })

  it('still delivers the message when Cloudflare is down (fail open)', async () => {
    siteverifyAnswer = { status: 502, body: {} }

    await request(app.getHttpServer())
      .post('/contact')
      .send({ ...VALID_CONTACT_MESSAGE, turnstileToken: 'solved-token' })
      .expect(204)

    expect(mockContactService.sendMessage).toHaveBeenCalledTimes(1)
  })

  it('works without a token when Turnstile is not configured', async () => {
    configuredSecretKey = undefined

    await request(app.getHttpServer()).post('/contact').send(VALID_CONTACT_MESSAGE).expect(204)

    expect(siteverifyCallCount).toBe(0)
  })
})

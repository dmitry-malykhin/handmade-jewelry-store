import { Controller, Get, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import type { Request } from 'express'
import * as request from 'supertest'
import { configureBodyParsers } from './body-parsers'
import { isAllowedCorsOrigin } from './cors'
import { configureSecurityHeaders } from './security-headers'

@Controller()
class HeadersProbeController {
  @Get('health')
  readHealth() {
    return { status: 'ok' }
  }

  @Post('webhook')
  @HttpCode(200)
  receiveWebhook(@Req() incomingRequest: RawBodyRequest<Request>) {
    return { rawBodyLength: incomingRequest.rawBody?.length ?? 0 }
  }
}

async function createAppWithSecurityHeaders(isProduction: boolean) {
  const testingModule = await Test.createTestingModule({
    controllers: [HeadersProbeController],
  }).compile()
  const app = testingModule.createNestApplication<NestExpressApplication>({ rawBody: true })
  configureSecurityHeaders(app, isProduction)
  configureBodyParsers(app)
  app.enableCors({
    origin: (origin, callback) => callback(null, isAllowedCorsOrigin(origin)),
    credentials: true,
  })
  await app.init()
  return app
}

// #769: HTTP-level, so the test sees the headers exactly as a browser or curl would.
describe('configureSecurityHeaders', () => {
  let productionApp: NestExpressApplication
  let developmentApp: NestExpressApplication

  beforeAll(async () => {
    productionApp = await createAppWithSecurityHeaders(true)
    developmentApp = await createAppWithSecurityHeaders(false)
  })

  afterAll(async () => {
    await productionApp.close()
    await developmentApp.close()
  })

  it('sends the hardened header set and hides the framework', async () => {
    const response = await request(productionApp.getHttpServer()).get('/health')

    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['cross-origin-resource-policy']).toBe('same-site')
    expect(response.headers['content-security-policy']).toBe(
      "default-src 'none';frame-ancestors 'none'",
    )
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(response.headers['x-powered-by']).toBeUndefined()
  })

  it('sends HSTS in production only', async () => {
    const productionResponse = await request(productionApp.getHttpServer()).get('/health')
    const developmentResponse = await request(developmentApp.getHttpServer()).get('/health')

    expect(productionResponse.headers['strict-transport-security']).toBe('max-age=15552000')
    expect(developmentResponse.headers['strict-transport-security']).toBeUndefined()
  })

  it('still answers a CORS preflight from the web origin', async () => {
    const webOrigin = 'http://localhost:3000'

    const response = await request(productionApp.getHttpServer())
      .options('/health')
      .set('Origin', webOrigin)
      .set('Access-Control-Request-Method', 'GET')

    expect(response.status).toBe(204)
    expect(response.headers['access-control-allow-origin']).toBe(webOrigin)
    expect(response.headers['access-control-allow-credentials']).toBe('true')
  })

  it('keeps the raw body Stripe webhook signature checks need', async () => {
    const rawPayload = JSON.stringify({ id: 'evt_test' })

    const response = await request(productionApp.getHttpServer())
      .post('/webhook')
      .set('Content-Type', 'application/json')
      .send(rawPayload)

    expect(response.body.rawBodyLength).toBe(Buffer.byteLength(rawPayload))
  })
})

import { Body, Controller, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import type { Request } from 'express'
import * as request from 'supertest'
import { configureBodyParsers } from './body-parsers'

@Controller('echo')
class BodyEchoController {
  @Post()
  @HttpCode(200)
  echoBody(@Body() requestBody: unknown, @Req() incomingRequest: RawBodyRequest<Request>) {
    return { receivedBody: requestBody, rawBodyLength: incomingRequest.rawBody?.length ?? 0 }
  }
}

// #730: HTTP-level, because the bug lived in middleware registration order, which
// controller unit tests never exercise.
describe('configureBodyParsers', () => {
  let app: NestExpressApplication

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({
      controllers: [BodyEchoController],
    }).compile()
    app = testingModule.createNestApplication<NestExpressApplication>({ rawBody: true })
    configureBodyParsers(app)
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  it('parses a regular application/json body', async () => {
    const response = await request(app.getHttpServer())
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'buyer@example.com' }))

    expect(response.body.receivedBody).toEqual({ email: 'buyer@example.com' })
  })

  it.each(['application/csp-report', 'application/reports+json'])(
    'parses a browser CSP report sent as %s',
    async (contentType) => {
      const response = await request(app.getHttpServer())
        .post('/echo')
        .set('Content-Type', contentType)
        .send(JSON.stringify({ 'csp-report': { 'violated-directive': 'script-src' } }))

      expect(response.body.receivedBody).toEqual({
        'csp-report': { 'violated-directive': 'script-src' },
      })
    },
  )

  it('keeps the raw body that Stripe webhook signature checks need', async () => {
    const rawPayload = JSON.stringify({ id: 'evt_test' })

    const response = await request(app.getHttpServer())
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send(rawPayload)

    expect(response.body.rawBodyLength).toBe(Buffer.byteLength(rawPayload))
  })
})

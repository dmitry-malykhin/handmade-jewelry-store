// @nestjs/schedule is ESM-only and ts-jest runs CJS (same stub as retention.service.spec);
// the scheduler is not what this test checks.
jest.mock('@nestjs/schedule', () => {
  class ScheduleModuleStub {}
  return {
    Cron: () => () => undefined,
    CronExpression: { EVERY_DAY_AT_3AM: '0 3 * * *' },
    ScheduleModule: { forRoot: () => ({ module: ScheduleModuleStub }) },
  }
})

import { Test } from '@nestjs/testing'
import { AppModule } from './app.module'

// #728: unit tests build modules piecemeal, so a provider Nest cannot resolve only
// surfaced when the real app booted. compile() resolves and instantiates the whole
// graph without onModuleInit, so no database or network is touched.
describe('AppModule dependency graph', () => {
  const originalEnv = { ...process.env }

  beforeAll(() => {
    process.env.JWT_SECRET ??= 'test-jwt-secret'
    process.env.JWT_REFRESH_SECRET ??= 'test-jwt-refresh-secret'
    process.env.DATABASE_URL ??= 'postgresql://user:password@localhost:5432/never_connected'
    process.env.STRIPE_SECRET_KEY ??= 'sk_test_never_used'
  })

  afterAll(() => {
    process.env = originalEnv
  })

  it('resolves every provider so the API can boot', async () => {
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile()

    expect(testingModule.get(AppModule)).toBeInstanceOf(AppModule)
    await testingModule.close()
  }, 30_000)
})

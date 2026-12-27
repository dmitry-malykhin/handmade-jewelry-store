import { describe, it, expect } from 'vitest'
import { resolveSentryRuntimeConfig, type SentryRuntimeInput } from '@jewelry/shared'

const TEST_DSN = 'https://public@o0.ingest.sentry.io/0'

function buildSentryInput(overrides: Partial<SentryRuntimeInput>): SentryRuntimeInput {
  return {
    dsn: TEST_DSN,
    explicitEnvironment: undefined,
    vercelEnvironment: undefined,
    nodeEnvironment: undefined,
    isSendingInDevelopmentForced: false,
    deployedTracesSampleRate: 0.1,
    ...overrides,
  }
}

// One row per deploy target from #758.
describe('resolveSentryRuntimeConfig', () => {
  it.each([
    [
      'local dev, DSN in .env.local',
      { nodeEnvironment: 'development' },
      { enabled: false, environment: 'development', tracesSampleRate: 1 },
    ],
    [
      'local dev with SENTRY_SEND_IN_DEVELOPMENT=true',
      { nodeEnvironment: 'development', isSendingInDevelopmentForced: true },
      { enabled: true, environment: 'development', tracesSampleRate: 1 },
    ],
    [
      'local production build (next start) without a deploy env',
      { nodeEnvironment: 'production' },
      { enabled: true, environment: 'production', tracesSampleRate: 0.1 },
    ],
    [
      'Vercel preview (NODE_ENV=production)',
      { nodeEnvironment: 'production', vercelEnvironment: 'preview' },
      { enabled: true, environment: 'preview', tracesSampleRate: 0.1 },
    ],
    [
      'Vercel production',
      { nodeEnvironment: 'production', vercelEnvironment: 'production' },
      { enabled: true, environment: 'production', tracesSampleRate: 0.1 },
    ],
    [
      'Vercel development (vercel dev)',
      { nodeEnvironment: 'development', vercelEnvironment: 'development' },
      { enabled: false, environment: 'development', tracesSampleRate: 1 },
    ],
    [
      'Fly staging (NODE_ENV=production, SENTRY_ENVIRONMENT=staging)',
      { nodeEnvironment: 'production', explicitEnvironment: 'staging' },
      { enabled: true, environment: 'staging', tracesSampleRate: 0.1 },
    ],
    [
      'Fly / ECS production',
      { nodeEnvironment: 'production', explicitEnvironment: 'production' },
      { enabled: true, environment: 'production', tracesSampleRate: 0.1 },
    ],
    [
      'no DSN',
      { dsn: undefined, nodeEnvironment: 'production', explicitEnvironment: 'production' },
      { enabled: false, environment: 'production', tracesSampleRate: 0.1 },
    ],
    [
      'blank DSN and blank explicit environment',
      { dsn: '  ', explicitEnvironment: ' ', nodeEnvironment: 'production' },
      { enabled: false, environment: 'production', tracesSampleRate: 0.1 },
    ],
  ])('%s', (_targetLabel, inputOverrides, expectedConfig) => {
    expect(resolveSentryRuntimeConfig(buildSentryInput(inputOverrides))).toEqual(expectedConfig)
  })

  it('lets an explicit environment win over the Vercel one', () => {
    expect(
      resolveSentryRuntimeConfig(
        buildSentryInput({ explicitEnvironment: 'staging', vercelEnvironment: 'preview' }),
      ).environment,
    ).toBe('staging')
  })
})

import { sanitizeForLog } from '../sanitize-for-log'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/common')
  await $allureSubSuite('sanitize-for-log')
  await $allureSeverity('normal')
})

describe('sanitizeForLog', () => {
  it('redacts password field', () => {
    const result = sanitizeForLog({ password: 'secret123', email: 'user@example.com' })

    expect(result.password).toBe('[REDACTED]')
    expect(result.email).toBe('us***@example.com')
  })

  it('redacts refreshToken field', () => {
    const result = sanitizeForLog({ refreshToken: 'eyJhbGc...', userId: 'abc' })

    expect(result.refreshToken).toBe('[REDACTED]')
    expect(result.userId).toBe('abc')
  })

  it('redacts accessToken field', () => {
    const result = sanitizeForLog({ accessToken: 'token-value' })

    expect(result.accessToken).toBe('[REDACTED]')
  })

  it('redacts jwtToken field', () => {
    const result = sanitizeForLog({ jwtToken: 'eyJ...' })

    expect(result.jwtToken).toBe('[REDACTED]')
  })

  it('redacts cardNumber and cvv fields', () => {
    const result = sanitizeForLog({ cardNumber: '4111111111111111', cvv: '123' })

    expect(result.cardNumber).toBe('[REDACTED]')
    expect(result.cvv).toBe('[REDACTED]')
  })

  it('does not mutate the original object', () => {
    const original = { password: 'secret', name: 'Alice' }
    sanitizeForLog(original)

    expect(original.password).toBe('secret')
  })

  it('leaves non-sensitive fields unchanged', () => {
    const input = { orderId: 'order-1', totalUsd: 99, itemCount: 2 }
    const result = sanitizeForLog(input)

    expect(result).toEqual(input)
  })

  it('handles empty object without errors', () => {
    expect(() => sanitizeForLog({})).not.toThrow()
    expect(sanitizeForLog({})).toEqual({})
  })

  it('masks e-mail addresses inside any string value, including the message', () => {
    const result = sanitizeForLog({ message: 'Email sent to jane@example.com', to: 'bob@shop.io' })

    expect(result).toEqual({ message: 'Email sent to ja***@example.com', to: 'bo***@shop.io' })
  })

  it('redacts sensitive keys in any spelling', () => {
    const result = sanitizeForLog({
      refresh_token: 'raw-refresh',
      'X-Api-Key': 'key',
      Authorization: 'Bearer abc',
      totpSecret: 'base32',
      newPassword: 'Secret123',
    })

    expect(Object.values(result)).toEqual(Array(5).fill('[REDACTED]'))
  })

  it('sanitises nested objects and arrays without touching the input', () => {
    const original = {
      order: { customer: { email: 'jane@example.com', token: 'abc' } },
      recipients: ['bob@shop.io'],
    }

    const result = sanitizeForLog(original)

    expect(result).toEqual({
      order: { customer: { email: 'ja***@example.com', token: '[REDACTED]' } },
      recipients: ['bo***@shop.io'],
    })
    expect(original.order.customer.token).toBe('abc')
  })

  it('leaves class instances such as Error and Date as they are', () => {
    const failure = new Error('boom')
    const createdAt = new Date(0)

    const result = sanitizeForLog({ failure, createdAt })

    expect(result.failure).toBe(failure)
    expect(result.createdAt).toBe(createdAt)
  })
})

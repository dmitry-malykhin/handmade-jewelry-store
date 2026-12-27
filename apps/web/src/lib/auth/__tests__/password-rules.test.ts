import { describe, it, expect } from 'vitest'
import { ApiError } from '@/lib/api/client'
import { findPasswordRuleViolation, isBreachedPasswordError } from '../password-rules'

describe('findPasswordRuleViolation', () => {
  it('accepts a password with lowercase, uppercase and a digit', () => {
    expect(findPasswordRuleViolation('ValidPass1')).toBeNull()
  })

  it('reports a short password as weak', () => {
    expect(findPasswordRuleViolation('Aa1')).toBe('weak')
  })

  it('reports a password without a digit as weak', () => {
    expect(findPasswordRuleViolation('NoDigitsHere')).toBe('weak')
  })

  it('accepts exactly 72 bytes', () => {
    expect(findPasswordRuleViolation('Aa1' + 'a'.repeat(69))).toBeNull()
  })

  it('reports a multibyte password over 72 bytes as too long', () => {
    expect(findPasswordRuleViolation('Aa1' + 'ж'.repeat(26) + 'b'.repeat(18))).toBe('tooLong')
  })
})

describe('isBreachedPasswordError', () => {
  it('recognises an ApiError whose body carries PASSWORD_BREACHED', () => {
    const breachedError = new ApiError(400, 'API 400: Breached', {
      message: 'Breached',
      errorCode: 'PASSWORD_BREACHED',
    })
    expect(isBreachedPasswordError(breachedError)).toBe(true)
  })

  it('ignores other ApiErrors and non-ApiError values', () => {
    expect(isBreachedPasswordError(new ApiError(400, 'API 400: Bad', { message: 'Bad' }))).toBe(
      false,
    )
    expect(isBreachedPasswordError(new ApiError(500, 'API 500'))).toBe(false)
    expect(isBreachedPasswordError(new Error('PASSWORD_BREACHED'))).toBe(false)
  })
})

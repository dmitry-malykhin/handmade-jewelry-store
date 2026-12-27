import { maskEmail, maskEmailsInText } from '../mask-email'

describe('maskEmail', () => {
  it('keeps the first two characters of the local part and the domain', () => {
    expect(maskEmail('jane.doe@example.com')).toBe('ja***@example.com')
  })

  it('does not reveal more than the local part has', () => {
    expect(maskEmail('j@example.com')).toBe('j***@example.com')
  })

  it('fully masks a value that is not an address', () => {
    expect(maskEmail('not-an-email')).toBe('***')
    expect(maskEmail('@example.com')).toBe('***')
    expect(maskEmail('jane@')).toBe('***')
  })
})

describe('maskEmailsInText', () => {
  it('masks every address inside free text', () => {
    expect(maskEmailsInText('Email sent to jane@example.com and bob.smith+1@shop.co.uk')).toBe(
      'Email sent to ja***@example.com and bo***@shop.co.uk',
    )
  })

  it('leaves text without addresses unchanged', () => {
    expect(maskEmailsInText('Order order-1 shipped')).toBe('Order order-1 shipped')
  })
})

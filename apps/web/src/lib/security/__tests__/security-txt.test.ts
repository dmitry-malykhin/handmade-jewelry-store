import { describe, it, expect } from 'vitest'
import { buildSecurityTxt } from '../security-txt'

describe('buildSecurityTxt', () => {
  const securityTxt = buildSecurityTxt({
    contactEmail: 'security@shop.test',
    siteUrl: 'https://shop.test/',
    generatedAt: new Date('2026-12-27T00:00:00.000Z'),
  })

  it('publishes a mailto contact and a canonical URL without a double slash', () => {
    expect(securityTxt).toContain('Contact: mailto:security@shop.test\n')
    expect(securityTxt).toContain('Canonical: https://shop.test/.well-known/security.txt\n')
  })

  it('expires 90 days after generation, inside the RFC 9116 one-year limit', () => {
    expect(securityTxt).toContain('Expires: 2027-03-27T00:00:00.000Z\n')
  })

  it('lists the store languages and ends with a newline', () => {
    expect(securityTxt).toContain('Preferred-Languages: en, ru, es\n')
    expect(securityTxt.endsWith('\n')).toBe(true)
  })
})

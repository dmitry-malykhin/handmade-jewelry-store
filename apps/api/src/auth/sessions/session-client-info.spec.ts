import type { Request } from 'express'
import { readSessionClientInfo, toIpPrefix } from './session-client-info'

describe('toIpPrefix (#710)', () => {
  it('keeps only the /24 of an IPv4 address', () => {
    expect(toIpPrefix('203.0.113.57')).toBe('203.0.113.x')
  })

  it('unwraps an IPv4-mapped IPv6 address before truncating', () => {
    expect(toIpPrefix('::ffff:198.51.100.7')).toBe('198.51.100.x')
  })

  it('keeps only the /48 of a full IPv6 address', () => {
    expect(toIpPrefix('2001:db8:85a3:1234:5678:8a2e:370:7334')).toBe('2001:db8:85a3::/48')
  })

  it('pads a compressed IPv6 address whose prefix has fewer than three groups', () => {
    expect(toIpPrefix('2001:db8::1')).toBe('2001:db8:0::/48')
  })

  it('returns null for the IPv6 loopback, which says nothing about location', () => {
    expect(toIpPrefix('::1')).toBeNull()
  })

  it('returns null for a missing or invalid address', () => {
    expect(toIpPrefix(undefined)).toBeNull()
    expect(toIpPrefix('not-an-ip')).toBeNull()
  })
})

describe('readSessionClientInfo', () => {
  it('reads the user agent and the IP prefix from the request', () => {
    const request = {
      headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) Safari/605.1.15' },
      ip: '203.0.113.57',
    } as unknown as Request

    expect(readSessionClientInfo(request)).toEqual({
      userAgent: 'Mozilla/5.0 (Macintosh) Safari/605.1.15',
      ipPrefix: '203.0.113.x',
    })
  })

  it('truncates an oversized user agent', () => {
    const request = { headers: { 'user-agent': 'x'.repeat(5000) }, ip: undefined } as Request

    expect(readSessionClientInfo(request).userAgent).toHaveLength(512)
  })

  it('stores nulls when the request carries neither header nor IP', () => {
    const request = { headers: {}, ip: undefined } as Request

    expect(readSessionClientInfo(request)).toEqual({ userAgent: null, ipPrefix: null })
  })
})

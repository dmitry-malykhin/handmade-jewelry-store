import type { Request } from 'express'
import { Prisma } from '@prisma/client'
import { resolveAuditTargetKeys, toIpPrefix } from '../admin-audit-request'
import { diffAuditSnapshots, toAuditSnapshot } from '../audited-entities'

function buildRequest(requestParts: Partial<Request>): Request {
  return { params: {}, body: {}, ...requestParts } as Request
}

describe('toIpPrefix', () => {
  it('keeps the first three IPv4 octets', () => {
    expect(toIpPrefix('203.0.113.42')).toBe('203.0.113.x')
    expect(toIpPrefix('::ffff:203.0.113.42')).toBe('203.0.113.x')
  })

  it('keeps the first three IPv6 groups, expanding "::" first', () => {
    expect(toIpPrefix('2001:db8:85a3:0:0:8a2e:370:7334')).toBe('2001:db8:85a3::/48')
    expect(toIpPrefix('2001:db8::1')).toBe('2001:db8:0::/48')
    expect(toIpPrefix('::1')).toBe('0:0:0::/48')
  })

  it('returns null for something that is not an IP address', () => {
    expect(toIpPrefix('not-an-ip')).toBeNull()
  })

  it('returns null without an address', () => {
    expect(toIpPrefix(undefined)).toBeNull()
  })
})

describe('resolveAuditTargetKeys', () => {
  it('reads ids from body items and ignores malformed entries', () => {
    const bulkShipRequest = buildRequest({
      body: { items: [{ orderId: 'o1' }, { orderId: 42 }, { orderId: 'o2' }] },
    })

    expect(
      resolveAuditTargetKeys(
        { from: 'bodyItems', name: 'items', field: 'orderId' },
        bulkShipRequest,
      ),
    ).toEqual({ lookupField: 'id', entityKeys: ['o1', 'o2'] })
  })

  it('returns null for creates, whose id only exists in the response', () => {
    expect(resolveAuditTargetKeys({ from: 'response' }, buildRequest({}))).toBeNull()
  })
})

describe('audit snapshots', () => {
  it('stores Decimal and Date values as strings, so a diff never suffers float rounding', () => {
    expect(
      toAuditSnapshot({
        price: new Prisma.Decimal('49.90'),
        expiresAt: new Date('2027-01-01T00:00:00.000Z'),
        maxUsages: null,
      }),
    ).toEqual({ price: '49.9', expiresAt: '2027-01-01T00:00:00.000Z', maxUsages: null })
  })

  it('lists only changed fields, and every field for a deletion', () => {
    expect(diffAuditSnapshots({ id: 'd1', value: 10 }, { id: 'd1', value: 15 })).toEqual({
      value: { from: 10, to: 15 },
    })
    expect(diffAuditSnapshots({ id: 'd1', value: 10 }, null)).toEqual({
      id: { from: 'd1', to: null },
      value: { from: 10, to: null },
    })
  })
})

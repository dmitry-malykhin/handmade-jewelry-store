import { isIPv4, isIPv6 } from 'net'
import type { Request } from 'express'

export interface SessionClientInfo {
  userAgent: string | null
  ipPrefix: string | null
}

export const NO_SESSION_CLIENT_INFO: SessionClientInfo = { userAgent: null, ipPrefix: null }

// Long enough for any real browser; caps what an attacker can make us store per row.
const MAX_STORED_USER_AGENT_LENGTH = 512

// #710: the sessions list only needs "roughly where", so the full address is never
// stored: an IPv4 /24 or an IPv6 /48 is what an ISP hands out to one area or customer.
export function toIpPrefix(ipAddress: string | undefined): string | null {
  if (!ipAddress) return null
  const ipv4MappedMatch = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ipAddress)
  const normalizedIp = ipv4MappedMatch?.[1] ?? ipAddress

  if (isIPv4(normalizedIp)) {
    return `${normalizedIp.split('.').slice(0, 3).join('.')}.x`
  }
  if (isIPv6(normalizedIp)) {
    const [headGroups = ''] = normalizedIp.split('::')
    const leadingGroups = headGroups.split(':').filter((group) => group !== '')
    // "::1" and "::" (loopback, unspecified) say nothing about where someone is.
    if (leadingGroups.length === 0) return null
    while (leadingGroups.length < 3) leadingGroups.push('0')
    return `${leadingGroups.slice(0, 3).join(':')}::/48`
  }
  return null
}

export function readSessionClientInfo(request: Request): SessionClientInfo {
  const userAgentHeader = request.headers['user-agent']
  return {
    userAgent: userAgentHeader ? userAgentHeader.slice(0, MAX_STORED_USER_AGENT_LENGTH) : null,
    ipPrefix: toIpPrefix(request.ip),
  }
}

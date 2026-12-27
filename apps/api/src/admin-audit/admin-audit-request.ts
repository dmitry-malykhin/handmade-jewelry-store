import { isIPv4, isIPv6 } from 'node:net'
import type { Request } from 'express'
import type { AuditKeySource } from './audit-action.decorator'
import type { AuditLookupField } from './audited-entities'

export interface AuditTargetKeys {
  lookupField: AuditLookupField
  entityKeys: string[]
}

function readBodyField(requestBody: unknown, fieldName: string): unknown {
  return typeof requestBody === 'object' && requestBody !== null
    ? (requestBody as Record<string, unknown>)[fieldName]
    : undefined
}

// null for creates: the id exists only after the handler ran (read from the response).
export function resolveAuditTargetKeys(
  keySource: AuditKeySource,
  request: Request,
): AuditTargetKeys | null {
  switch (keySource.from) {
    case 'param': {
      const paramValue = request.params[keySource.name]
      return {
        lookupField: keySource.lookupField ?? 'id',
        entityKeys: typeof paramValue === 'string' ? [paramValue] : [],
      }
    }
    case 'bodyIds': {
      const bodyIds = readBodyField(request.body, keySource.name)
      return {
        lookupField: 'id',
        entityKeys: Array.isArray(bodyIds)
          ? bodyIds.filter((bodyId): bodyId is string => typeof bodyId === 'string')
          : [],
      }
    }
    case 'bodyItems': {
      const bodyItems = readBodyField(request.body, keySource.name)
      return {
        lookupField: 'id',
        entityKeys: Array.isArray(bodyItems)
          ? bodyItems
              .map((bodyItem) => readBodyField(bodyItem, keySource.field))
              .filter((entityKey): entityKey is string => typeof entityKey === 'string')
          : [],
      }
    }
    case 'singleton':
      return { lookupField: 'id', entityKeys: [keySource.key] }
    case 'response':
      return null
  }
}

export function readCreatedEntityId(responseBody: unknown): string | null {
  const createdEntityId = readBodyField(responseBody, 'id')
  return typeof createdEntityId === 'string' ? createdEntityId : null
}

const IPV6_GROUP_COUNT = 8

// "2001:db8::1" → 8 groups, so the prefix is taken from the real leading groups.
function expandIpv6Groups(ipv6Address: string): string[] {
  const [leadingPart = '', trailingPart] = ipv6Address.split('::')
  const leadingGroups = leadingPart === '' ? [] : leadingPart.split(':')
  if (trailingPart === undefined) return leadingGroups
  const trailingGroups = trailingPart === '' ? [] : trailingPart.split(':')
  const zeroGroups = Array<string>(
    IPV6_GROUP_COUNT - leadingGroups.length - trailingGroups.length,
  ).fill('0')
  return [...leadingGroups, ...zeroGroups, ...trailingGroups]
}

// Enough to tell "our office" from "another country" without storing a full address.
export function toIpPrefix(ipAddress: string | undefined): string | null {
  if (!ipAddress) return null
  const ipv4Address = ipAddress.replace(/^::ffff:/i, '')
  if (isIPv4(ipv4Address)) return `${ipv4Address.split('.').slice(0, 3).join('.')}.x`
  if (!isIPv6(ipAddress)) return null
  return `${expandIpv6Groups(ipAddress).slice(0, 3).join(':')}::/48`
}

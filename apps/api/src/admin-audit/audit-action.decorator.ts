import { SetMetadata } from '@nestjs/common'
import type { AuditedEntityType, AuditLookupField } from './audited-entities'

// Where the interceptor finds the ids of the entities an admin action touches.
export type AuditKeySource =
  | { from: 'param'; name: string; lookupField?: AuditLookupField }
  | { from: 'bodyIds'; name: string }
  | { from: 'bodyItems'; name: string; field: string }
  | { from: 'singleton'; key: string }
  | { from: 'response' }

export interface AuditActionOptions {
  action: string
  entityType: AuditedEntityType
  keySource: AuditKeySource
}

export const AUDIT_ACTION_METADATA = 'admin-audit:action'

// Every admin mutation carries one of these; AdminAuditInterceptor writes the entry (#772).
export const AuditAction = (auditActionOptions: AuditActionOptions) =>
  SetMetadata(AUDIT_ACTION_METADATA, auditActionOptions)

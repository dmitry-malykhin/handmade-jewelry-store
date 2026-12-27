import { apiClient } from './client'
import { toQueryString } from './query-string'

export const AUDITED_ENTITY_TYPES = [
  'Product',
  'Discount',
  'SiteSettings',
  'Order',
  'Category',
  'Review',
  'System',
] as const

export type AuditedEntityType = (typeof AUDITED_ENTITY_TYPES)[number]

export type AuditFieldValue = string | number | boolean | null

export interface AuditedEntityChange {
  entityId: string
  diff: Record<string, { from: AuditFieldValue; to: AuditFieldValue }>
}

export interface AdminAuditEntry {
  id: string
  action: string
  entityType: AuditedEntityType
  entityId: string | null
  changes: { request?: Record<string, unknown>; entities?: AuditedEntityChange[] }
  ipPrefix: string | null
  createdAt: string
  actorUserId: string
  actorEmail: string | null
}

export interface AdminAuditLogResponse {
  data: AdminAuditEntry[]
  meta: { totalCount: number; page: number; limit: number; totalPages: number }
}

export interface AdminAuditLogQueryParams {
  page: number
  limit: number
  entityType?: AuditedEntityType
}

export async function fetchAdminAuditLog(
  params: AdminAuditLogQueryParams,
  accessToken: string,
): Promise<AdminAuditLogResponse> {
  return apiClient<AdminAuditLogResponse>(`/api/admin/audit-log${toQueryString(params)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

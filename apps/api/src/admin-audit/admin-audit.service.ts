import { Injectable, Logger } from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import * as Sentry from '@sentry/nestjs'
import type { Request } from 'express'
import { paginate, type PaginatedResult } from '../common/pagination/paginate'
import { sanitizeForLog } from '../common/utils/sanitize-for-log'
import { PrismaService } from '../prisma/prisma.service'
import type { AuditActionOptions } from './audit-action.decorator'
import {
  diffAuditSnapshots,
  loadAuditSnapshots,
  type AuditSnapshot,
  type AuditedEntityType,
  type AuditLookupField,
} from './audited-entities'
import { readCreatedEntityId, toIpPrefix } from './admin-audit-request'
import type { AdminAuditQueryDto } from './dto/admin-audit-query.dto'

const MAX_USER_AGENT_LENGTH = 300

export interface RecordAdminActionInput {
  actorUserId: string
  auditActionOptions: AuditActionOptions
  request: Request
  beforeSnapshots: AuditSnapshot[]
  responseBody: unknown
}

export interface AdminAuditEntry {
  id: string
  action: string
  entityType: string
  entityId: string | null
  changes: Prisma.JsonValue
  ipPrefix: string | null
  createdAt: Date
  actorUserId: string
  actorEmail: string | null
}

@Injectable()
export class AdminAuditService {
  private readonly logger = new Logger(AdminAuditService.name)

  constructor(private readonly prismaService: PrismaService) {}

  loadSnapshots(
    entityType: AuditedEntityType,
    lookupField: AuditLookupField,
    entityKeys: string[],
  ): Promise<AuditSnapshot[]> {
    return loadAuditSnapshots(this.prismaService, entityType, lookupField, entityKeys)
  }

  // Never throws: the admin action already succeeded, and failing its response would make
  // the admin retry a refund or price change. A missed entry is reported to Sentry instead.
  async recordAdminAction(recordInput: RecordAdminActionInput): Promise<void> {
    const { actorUserId, auditActionOptions, request, beforeSnapshots, responseBody } = recordInput
    try {
      const createdEntityId = readCreatedEntityId(responseBody)
      const touchedEntityIds =
        beforeSnapshots.length > 0
          ? beforeSnapshots.map((beforeSnapshot) => String(beforeSnapshot.id))
          : createdEntityId
            ? [createdEntityId]
            : []
      const afterSnapshots = await this.loadSnapshots(
        auditActionOptions.entityType,
        'id',
        touchedEntityIds,
      )

      const auditedEntities = touchedEntityIds.map((touchedEntityId) => ({
        entityId: touchedEntityId,
        diff: diffAuditSnapshots(
          beforeSnapshots.find((beforeSnapshot) => beforeSnapshot.id === touchedEntityId) ?? null,
          afterSnapshots.find((afterSnapshot) => afterSnapshot.id === touchedEntityId) ?? null,
        ),
      }))

      const requestBody =
        typeof request.body === 'object' && request.body !== null && !Array.isArray(request.body)
          ? sanitizeForLog(request.body as Record<string, unknown>)
          : {}

      await this.prismaService.adminAuditLog.create({
        data: {
          actorUserId,
          action: auditActionOptions.action,
          entityType: auditActionOptions.entityType,
          entityId: touchedEntityIds.length === 1 ? (touchedEntityIds[0] ?? null) : null,
          changes: {
            request: requestBody,
            entities: auditedEntities,
          } as Prisma.InputJsonObject,
          ipPrefix: toIpPrefix(request.ip),
          userAgent: request.get('user-agent')?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
        },
      })
    } catch (error) {
      this.logger.error({
        msg: 'admin_audit.record_failed',
        action: auditActionOptions.action,
        error: error instanceof Error ? error.message : String(error),
      })
      Sentry.captureException(error)
    }
  }

  async listAuditEntries(
    adminAuditQueryDto: AdminAuditQueryDto,
  ): Promise<PaginatedResult<AdminAuditEntry>> {
    const where: Prisma.AdminAuditLogWhereInput = {
      ...(adminAuditQueryDto.entityType ? { entityType: adminAuditQueryDto.entityType } : {}),
      ...(adminAuditQueryDto.entityId ? { entityId: adminAuditQueryDto.entityId } : {}),
      ...(adminAuditQueryDto.actorUserId ? { actorUserId: adminAuditQueryDto.actorUserId } : {}),
    }

    return paginate(
      adminAuditQueryDto,
      async (skip, take) => {
        const auditRows = await this.prismaService.adminAuditLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        })
        const actorUsers = await this.prismaService.user.findMany({
          where: { id: { in: [...new Set(auditRows.map((auditRow) => auditRow.actorUserId))] } },
          select: { id: true, email: true },
        })
        const actorEmailById = new Map(
          actorUsers.map((actorUser) => [actorUser.id, actorUser.email]),
        )
        return auditRows.map((auditRow) => ({
          id: auditRow.id,
          action: auditRow.action,
          entityType: auditRow.entityType,
          entityId: auditRow.entityId,
          changes: auditRow.changes,
          ipPrefix: auditRow.ipPrefix,
          createdAt: auditRow.createdAt,
          actorUserId: auditRow.actorUserId,
          actorEmail: actorEmailById.get(auditRow.actorUserId) ?? null,
        }))
      },
      () => this.prismaService.adminAuditLog.count({ where }),
    )
  }
}

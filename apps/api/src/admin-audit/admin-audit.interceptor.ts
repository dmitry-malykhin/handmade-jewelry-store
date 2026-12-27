import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import { concatMap, type Observable } from 'rxjs'
import { AUDIT_ACTION_METADATA, type AuditActionOptions } from './audit-action.decorator'
import { resolveAuditTargetKeys } from './admin-audit-request'
import { AdminAuditService } from './admin-audit.service'
import type { AuditSnapshot } from './audited-entities'

// Snapshots the entity before the handler and writes one audit entry after it succeeds.
// Failed handlers write nothing: the change did not happen.
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly adminAuditService: AdminAuditService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const auditActionOptions = this.reflector.get<AuditActionOptions | undefined>(
      AUDIT_ACTION_METADATA,
      context.getHandler(),
    )
    if (!auditActionOptions || context.getType() !== 'http') return next.handle()

    const request = context.switchToHttp().getRequest<Request & { user?: { id?: string } }>()
    const actorUserId = request.user?.id
    if (!actorUserId) return next.handle()

    const auditTargetKeys = resolveAuditTargetKeys(auditActionOptions.keySource, request)
    const beforeSnapshots: AuditSnapshot[] = auditTargetKeys
      ? await this.adminAuditService.loadSnapshots(
          auditActionOptions.entityType,
          auditTargetKeys.lookupField,
          auditTargetKeys.entityKeys,
        )
      : []

    return next.handle().pipe(
      concatMap(async (responseBody: unknown) => {
        await this.adminAuditService.recordAdminAction({
          actorUserId,
          auditActionOptions,
          request,
          beforeSnapshots,
          responseBody,
        })
        return responseBody
      }),
    )
  }
}

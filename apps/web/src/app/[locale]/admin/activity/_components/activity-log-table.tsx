'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  AUDITED_ENTITY_TYPES,
  fetchAdminAuditLog,
  type AuditedEntityType,
} from '@/lib/api/admin-audit'
import { useAuthStore } from '@/store/auth.store'
import { AuditChangeList } from './audit-change-list'

const PAGE_SIZE = 30
const ALL_ENTITY_TYPES = 'ALL'

export function ActivityLogTable() {
  const t = useTranslations('admin')
  const accessToken = useAuthStore((state) => state.accessToken)
  const [page, setPage] = useState(1)
  const [entityTypeFilter, setEntityTypeFilter] = useState<
    AuditedEntityType | typeof ALL_ENTITY_TYPES
  >(ALL_ENTITY_TYPES)

  const { data: auditLog, isPending } = useQuery({
    queryKey: ['admin-audit-log', { page, entityTypeFilter }],
    queryFn: () =>
      fetchAdminAuditLog(
        {
          page,
          limit: PAGE_SIZE,
          entityType: entityTypeFilter === ALL_ENTITY_TYPES ? undefined : entityTypeFilter,
        },
        accessToken ?? '',
      ),
    enabled: accessToken !== null,
  })

  function handleEntityTypeFilterChange(selectedEntityType: string) {
    setEntityTypeFilter(selectedEntityType as AuditedEntityType | typeof ALL_ENTITY_TYPES)
    setPage(1)
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 id="activity-heading" className="text-xl font-semibold text-foreground">
          {t('activityTitle')}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t('activityDescription')}</p>
      </div>

      <Select value={entityTypeFilter} onValueChange={handleEntityTypeFilterChange}>
        <SelectTrigger className="w-48" aria-label={t('activityEntityFilterAriaLabel')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_ENTITY_TYPES}>{t('activityEntityAll')}</SelectItem>
          {AUDITED_ENTITY_TYPES.map((auditedEntityType) => (
            <SelectItem key={auditedEntityType} value={auditedEntityType}>
              {t(`activityEntity${auditedEntityType}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isPending && (
        <p className="text-sm text-muted-foreground" role="status">
          {t('activityLoading')}
        </p>
      )}

      {auditLog && auditLog.data.length === 0 && (
        <p className="text-sm text-muted-foreground" role="status">
          {t('activityEmpty')}
        </p>
      )}

      {auditLog && auditLog.data.length > 0 && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('activityColTime')}</TableHead>
                <TableHead>{t('activityColActor')}</TableHead>
                <TableHead>{t('activityColAction')}</TableHead>
                <TableHead>{t('activityColChanges')}</TableHead>
                <TableHead>{t('activityColIp')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auditLog.data.map((auditEntry) => (
                <TableRow key={auditEntry.id}>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    <time dateTime={auditEntry.createdAt}>
                      {new Date(auditEntry.createdAt).toLocaleString()}
                    </time>
                  </TableCell>
                  <TableCell className="text-sm text-foreground">
                    {auditEntry.actorEmail ?? auditEntry.actorUserId}
                  </TableCell>
                  <TableCell className="text-sm">
                    <code className="text-foreground">{auditEntry.action}</code>
                    <p className="text-xs text-muted-foreground">
                      {t(`activityEntity${auditEntry.entityType}`)}
                    </p>
                  </TableCell>
                  <TableCell className="text-sm">
                    <AuditChangeList entityChanges={auditEntry.changes.entities ?? []} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {auditEntry.ipPrefix ?? t('activityEmptyValue')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {auditLog.meta.totalPages > 1 && (
            <nav
              aria-label={t('activityPaginationAriaLabel')}
              className="flex items-center justify-between"
            >
              <p className="text-sm text-muted-foreground">
                {t('activityPaginationPageOf', {
                  page: auditLog.meta.page,
                  totalPages: auditLog.meta.totalPages,
                })}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                >
                  {t('activityPaginationPrev')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= auditLog.meta.totalPages}
                  onClick={() => setPage((prev) => prev + 1)}
                >
                  {t('activityPaginationNext')}
                </Button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  )
}

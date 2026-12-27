import { useTranslations } from 'next-intl'
import type { AuditedEntityChange, AuditFieldValue } from '@/lib/api/admin-audit'

interface AuditChangeListProps {
  entityChanges: AuditedEntityChange[]
}

export function AuditChangeList({ entityChanges }: AuditChangeListProps) {
  const t = useTranslations('admin')

  function formatAuditValue(auditValue: AuditFieldValue): string {
    return auditValue === null || auditValue === '' ? t('activityEmptyValue') : String(auditValue)
  }

  const fieldChanges = entityChanges.flatMap((entityChange) =>
    Object.entries(entityChange.diff).map(([fieldName, fieldDiff]) => ({
      key: `${entityChange.entityId}-${fieldName}`,
      entityId: entityChange.entityId,
      fieldName,
      fieldDiff,
    })),
  )

  if (fieldChanges.length === 0) {
    return <span className="text-muted-foreground">{t('activityNoFieldChanges')}</span>
  }

  return (
    <ul role="list" className="space-y-0.5">
      {fieldChanges.map((fieldChange) => (
        <li key={fieldChange.key}>
          {entityChanges.length > 1 && (
            <span className="text-muted-foreground">{fieldChange.entityId.slice(-6)} · </span>
          )}
          <span className="font-medium text-foreground">{fieldChange.fieldName}</span>{' '}
          <span className="text-muted-foreground">
            {formatAuditValue(fieldChange.fieldDiff.from)}
          </span>{' '}
          <span aria-hidden="true">→</span>
          <span className="sr-only">{t('activityChangedTo')}</span>{' '}
          <span className="text-foreground">{formatAuditValue(fieldChange.fieldDiff.to)}</span>
        </li>
      ))}
    </ul>
  )
}

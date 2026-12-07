'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'

interface AdminOrdersBulkBarProps {
  selectedCount: number
  onShipClick: () => void
  onClear: () => void
  isPending: boolean
}

// #478: mirrors AdminProductsBulkBar — one bulk action for orders (mark
// shipped), so this stays a plain bar with no confirm step of its own; the
// bulk-ship dialog below owns its own confirm via the tracking-number form.
export function AdminOrdersBulkBar({
  selectedCount,
  onShipClick,
  onClear,
  isPending,
}: AdminOrdersBulkBarProps) {
  const t = useTranslations('admin')

  if (selectedCount === 0) return null

  return (
    <div
      className="mb-3 flex flex-wrap items-center gap-3 rounded-md border border-border bg-accent/40 px-4 py-2"
      role="region"
      aria-label={t('ordersBulkSelectedCount', { count: selectedCount })}
    >
      <span className="text-sm font-medium text-foreground">
        {t('ordersBulkSelectedCount', { count: selectedCount })}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={isPending} onClick={onShipClick}>
          {t('ordersBulkShipButton')}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={onClear}>
          {t('ordersBulkShipClear')}
        </Button>
      </div>
    </div>
  )
}

'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Clock, FileEdit, PackageX, Star } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Link } from '@/i18n/navigation'
import { useAuthStore } from '@/store/auth.store'
import { fetchAdminInbox, type AdminInbox } from '@/lib/api/admin'

type InboxRowKey =
  | 'actionInboxNewPaidOrders'
  | 'actionInboxOverdueProduction'
  | 'actionInboxPendingReviews'
  | 'actionInboxLowStock'
  | 'actionInboxDraftProducts'

interface InboxRow {
  key: InboxRowKey
  href: string
  getCount: (inbox: AdminInbox) => number
  icon: React.ReactNode
  variant: 'warn' | 'info'
}

const INBOX_ROWS: InboxRow[] = [
  {
    key: 'actionInboxNewPaidOrders',
    href: '/admin/orders?status=PAID',
    getCount: (inbox) => inbox.newPaidOrdersCount,
    icon: <Clock className="size-4" aria-hidden="true" />,
    variant: 'info',
  },
  {
    key: 'actionInboxOverdueProduction',
    href: '/admin/orders/production',
    getCount: (inbox) => inbox.overdueProductionCount,
    icon: <AlertTriangle className="size-4" aria-hidden="true" />,
    variant: 'warn',
  },
  {
    key: 'actionInboxPendingReviews',
    href: '/admin/reviews?status=PENDING',
    getCount: (inbox) => inbox.pendingReviewsCount,
    icon: <Star className="size-4" aria-hidden="true" />,
    variant: 'info',
  },
  {
    key: 'actionInboxLowStock',
    href: '/admin/inventory?lowStockOnly=true',
    getCount: (inbox) => inbox.lowStockCount,
    icon: <PackageX className="size-4" aria-hidden="true" />,
    variant: 'warn',
  },
  {
    key: 'actionInboxDraftProducts',
    href: '/admin/products?status=DRAFT',
    getCount: (inbox) => inbox.draftProductsCount,
    icon: <FileEdit className="size-4" aria-hidden="true" />,
    variant: 'info',
  },
]

// #479: replaces the lifetime-totals-only view with a "what needs attention
// today" surface. Rows with a non-zero count are prioritised; zero counts
// render muted so the owner can see at a glance that nothing is pending.
export function ActionInboxWidget() {
  const t = useTranslations('admin')
  const accessToken = useAuthStore((state) => state.accessToken)

  const { data: inbox, isPending } = useQuery({
    queryKey: ['admin', 'inbox'],
    queryFn: () => fetchAdminInbox(accessToken ?? ''),
    enabled: accessToken !== null,
  })

  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {t('actionInboxTitle')}
      </h2>
      <ul role="list" className="divide-y divide-border">
        {INBOX_ROWS.map((row) => {
          const count = inbox ? row.getCount(inbox) : 0
          const isAttention = count > 0
          return (
            <li key={row.key}>
              <Link
                href={row.href}
                className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-accent/40"
              >
                <span
                  className={
                    isAttention && row.variant === 'warn'
                      ? 'flex items-center gap-2 text-destructive'
                      : isAttention
                        ? 'flex items-center gap-2 text-foreground'
                        : 'flex items-center gap-2 text-muted-foreground'
                  }
                >
                  {row.icon}
                  <span className="text-sm">{t(row.key)}</span>
                </span>
                <span
                  aria-label={t('actionInboxCountAriaLabel', { count })}
                  className={
                    isAttention
                      ? 'min-w-6 rounded-md bg-foreground px-2 py-0.5 text-center text-xs font-semibold text-background'
                      : 'min-w-6 text-center text-xs text-muted-foreground'
                  }
                >
                  {isPending ? '—' : count}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

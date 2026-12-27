import type { ReactNode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render as renderWithRtl, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import enMessages from '../../../../../../../messages/en.json'
import esMessages from '../../../../../../../messages/es.json'
import ruMessages from '../../../../../../../messages/ru.json'
import type * as AdminAuditApiModule from '@/lib/api/admin-audit'
import type { AdminAuditLogResponse } from '@/lib/api/admin-audit'
import { ActivityLogTable } from '../activity-log-table'

const fetchAdminAuditLogMock = vi.fn()

vi.mock('@/lib/api/admin-audit', async () => {
  const actual = await vi.importActual<typeof AdminAuditApiModule>('@/lib/api/admin-audit')
  return {
    ...actual,
    fetchAdminAuditLog: (...args: unknown[]) => fetchAdminAuditLogMock(...args),
  }
})

vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'test-token' }),
}))

const MESSAGES_BY_LOCALE = { en: enMessages, ru: ruMessages, es: esMessages }

function renderInLocale(locale: keyof typeof MESSAGES_BY_LOCALE) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function LocaleProviders({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={MESSAGES_BY_LOCALE[locale]}>
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
  }
  return renderWithRtl(<ActivityLogTable />, { wrapper: LocaleProviders })
}

const priceChangeResponse: AdminAuditLogResponse = {
  data: [
    {
      id: 'audit-1',
      action: 'product.update',
      entityType: 'Product',
      entityId: 'prod-1',
      changes: {
        request: { price: 39 },
        entities: [{ entityId: 'prod-1', diff: { price: { from: '49', to: '39' } } }],
      },
      ipPrefix: '203.0.113.x',
      createdAt: '2026-12-27T10:00:00.000Z',
      actorUserId: 'admin-1',
      actorEmail: 'owner@shop.test',
    },
  ],
  meta: { totalCount: 1, page: 1, limit: 30, totalPages: 1 },
}

describe('ActivityLogTable (#772)', () => {
  beforeEach(() => {
    fetchAdminAuditLogMock.mockReset()
  })

  it.each([
    ['en', 'Activity log', 'Admin'],
    ['ru', 'Журнал действий', 'Администратор'],
    ['es', 'Registro de actividad', 'Administrador'],
  ] as const)(
    'lists who changed which price from what to what (%s)',
    async (locale, expectedHeading, expectedActorColumn) => {
      fetchAdminAuditLogMock.mockResolvedValue(priceChangeResponse)

      renderInLocale(locale)

      expect(screen.getByRole('heading', { name: expectedHeading })).toBeInTheDocument()
      await waitFor(() => {
        expect(screen.getByText('owner@shop.test')).toBeInTheDocument()
      })
      expect(screen.getByRole('columnheader', { name: expectedActorColumn })).toBeInTheDocument()
      expect(screen.getByText('product.update')).toBeInTheDocument()
      const priceChange = screen.getByText('price').closest('li')
      expect(priceChange).toHaveTextContent(/49.*39/)
      expect(screen.getByText('203.0.113.x')).toBeInTheDocument()
    },
  )

  it('shows the empty state when nothing was recorded', async () => {
    fetchAdminAuditLogMock.mockResolvedValue({
      data: [],
      meta: { totalCount: 0, page: 1, limit: 30, totalPages: 0 },
    })

    renderInLocale('en')

    await waitFor(() => {
      expect(screen.getByText('No admin activity recorded yet.')).toBeInTheDocument()
    })
  })

  it('requests the first page without an entity filter by default', async () => {
    fetchAdminAuditLogMock.mockResolvedValue(priceChangeResponse)

    renderInLocale('en')

    await waitFor(() => {
      expect(fetchAdminAuditLogMock).toHaveBeenCalledWith(
        { page: 1, limit: 30, entityType: undefined },
        'test-token',
      )
    })
  })
})

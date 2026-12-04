'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { ArrowLeft } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/auth.store'
import { useCartStore } from '@/store'
import { fetchOrderById, type OrderDetails } from '@/lib/api/orders'
import { ConfirmationOrderItems } from '@/app/[locale]/checkout/confirmation/[orderId]/_components/confirmation-order-items'
import { buildCartItemsFromOrder } from '../../_lib/build-cart-items-from-order'
import { estimateOrderArrival } from '../../_lib/estimate-order-arrival'

const STATUS_BADGE_VARIANT: Record<OrderDetails['status'], string> = {
  PENDING: 'bg-muted text-muted-foreground',
  PAID: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  PROCESSING: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  SHIPPED: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  DELIVERED: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  CANCELLED: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  REFUNDED: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-300',
  PARTIALLY_REFUNDED: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  ON_HOLD: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
}

function formatDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatPrice(amount: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount)
}

interface OrderDetailViewProps {
  orderId: string
}

export function OrderDetailView({ orderId }: OrderDetailViewProps) {
  const t = useTranslations('account.orders')
  const accessToken = useAuthStore((state) => state.accessToken)
  const addCartItem = useCartStore((state) => state.addItem)

  const [order, setOrder] = useState<OrderDetails | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    fetchOrderById(orderId, { jwt: accessToken })
      .then(setOrder)
      .catch(() => setLoadError(t('loadError')))
  }, [accessToken, orderId, t])

  function handleReorder() {
    if (!order) return
    const cartItems = buildCartItemsFromOrder(order.items)
    for (const cartItem of cartItems) {
      addCartItem(cartItem)
    }
    toast.success(t('reorderSuccess'))
  }

  if (loadError) {
    return (
      <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-6">
        <p className="text-sm text-destructive">{loadError}</p>
      </div>
    )
  }

  if (order === null) {
    return (
      <div
        aria-busy="true"
        aria-label={t('loading')}
        className="h-64 animate-pulse rounded-lg border border-border bg-card"
      />
    )
  }

  const arrivalEstimate = estimateOrderArrival(order.status, order.createdAt, order.items)

  return (
    <>
      <Link
        href="/account/orders"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('backToOrders')}
      </Link>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="order-detail-heading" className="text-2xl font-light">
            {t('orderNumber')} #{order.id.slice(0, 8).toUpperCase()}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{formatDate(order.createdAt)}</p>
        </div>
        <span
          className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-medium ${STATUS_BADGE_VARIANT[order.status]}`}
        >
          {t(`status.${order.status}`)}
        </span>
      </div>

      {arrivalEstimate && (
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-foreground">
          {t('arrivingBy', { date: arrivalEstimate })}
        </p>
      )}

      {order.trackingNumber && (
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            {t('trackingLabel')}
          </p>
          <p className="mt-1 font-mono text-sm text-foreground">
            {order.shippingCarrier ? `${order.shippingCarrier} — ` : ''}
            {order.trackingNumber}
          </p>
        </div>
      )}

      <div className="rounded-lg border border-border bg-card p-5">
        <ConfirmationOrderItems items={order.items} />

        <div className="mt-4 space-y-1 border-t border-border pt-4 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>{t('subtotalLabel')}</span>
            <span>{formatPrice(order.subtotal)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>{t('shippingLabel')}</span>
            <span>{formatPrice(order.shippingCost)}</span>
          </div>
          <div className="flex justify-between text-base font-semibold text-foreground">
            <span>{t('totalLabel')}</span>
            <span>{formatPrice(order.total)}</span>
          </div>
        </div>
      </div>

      <address className="rounded-lg border border-border bg-card p-5 text-sm not-italic text-foreground">
        <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
          {t('shippingAddressLabel')}
        </p>
        <p className="font-medium">{order.shippingAddress.fullName}</p>
        <p>{order.shippingAddress.addressLine1}</p>
        {order.shippingAddress.addressLine2 && <p>{order.shippingAddress.addressLine2}</p>}
        <p>
          {order.shippingAddress.city}
          {order.shippingAddress.state ? `, ${order.shippingAddress.state}` : ''}{' '}
          {order.shippingAddress.postalCode}
        </p>
        <p>{order.shippingAddress.country}</p>
      </address>

      <Button type="button" variant="outline" onClick={handleReorder}>
        {t('reorderAction')}
      </Button>
    </>
  )
}

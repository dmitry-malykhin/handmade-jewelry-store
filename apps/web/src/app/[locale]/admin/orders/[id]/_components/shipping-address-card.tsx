'use client'

import { Gift } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { AdminOrderDetail as AdminOrderDetailType } from '@/lib/api/orders'

export function ShippingAddressCard({ order }: { order: AdminOrderDetailType }) {
  const t = useTranslations('admin')
  const { shippingAddress, orderNote, isGiftWrapped, hideGiftPrices } = order
  return (
    <section
      aria-labelledby="shipping-address-heading"
      className="rounded-lg border border-border bg-card p-4"
    >
      <h2
        id="shipping-address-heading"
        className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
      >
        {t('orderDetailSectionShipping')}
      </h2>
      <address className="space-y-0.5 text-sm not-italic text-foreground">
        <p className="font-medium">{shippingAddress.fullName}</p>
        <p>{shippingAddress.addressLine1}</p>
        {shippingAddress.addressLine2 && <p>{shippingAddress.addressLine2}</p>}
        <p>
          {shippingAddress.city}
          {shippingAddress.state ? `, ${shippingAddress.state}` : ''} {shippingAddress.postalCode}
        </p>
        <p>{shippingAddress.country}</p>
        {shippingAddress.phone && (
          <p className="pt-1 text-muted-foreground">{shippingAddress.phone}</p>
        )}
      </address>
      {orderNote && (
        <div className="mt-4 border-t border-border pt-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('orderDetailBuyerNote')}
          </p>
          <p className="whitespace-pre-line text-sm text-foreground">{orderNote}</p>
        </div>
      )}
      {/* #474: packing instructions — no automated packing-slip generation
          exists yet, so this is the actionable signal for whoever fulfills
          the order. */}
      {(isGiftWrapped || hideGiftPrices) && (
        <div className="mt-4 flex items-start gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 p-3">
          <Gift className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <ul className="space-y-0.5 text-sm text-foreground">
            {isGiftWrapped && <li>{t('orderDetailGiftWrapInstruction')}</li>}
            {hideGiftPrices && <li>{t('orderDetailHidePricesInstruction')}</li>}
          </ul>
        </div>
      )}
    </section>
  )
}

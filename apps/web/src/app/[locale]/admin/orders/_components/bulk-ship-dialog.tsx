'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SHIPPING_CARRIERS } from '../_lib/order-transitions'

const DEFAULT_CARRIER: string = SHIPPING_CARRIERS[0]

export interface BulkShipOrderRow {
  id: string
}

interface BulkShipDialogProps {
  open: boolean
  orders: BulkShipOrderRow[]
  isPending: boolean
  onClose: () => void
  onConfirm: (values: {
    shippingCarrier: string
    items: Array<{ orderId: string; trackingNumber: string }>
  }) => void
}

// #478: one carrier for the whole batch (a post-office run is one carrier
// drop-off) + one tracking number per order. Submit stays disabled until
// every order in the batch has a tracking number — a half-filled batch would
// silently skip orders at bulkMarkShipped() time, which is confusing feedback
// compared to catching it here.
export function BulkShipDialog({
  open,
  orders,
  isPending,
  onClose,
  onConfirm,
}: BulkShipDialogProps) {
  const t = useTranslations('admin')
  const [shippingCarrier, setShippingCarrier] = useState<string>(DEFAULT_CARRIER)
  const [trackingNumbers, setTrackingNumbers] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) {
      setShippingCarrier(DEFAULT_CARRIER)
      setTrackingNumbers({})
    }
  }, [open])

  const canSubmit =
    !isPending &&
    orders.length > 0 &&
    orders.every((order) => (trackingNumbers[order.id] ?? '').trim().length > 0)

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) return
    onConfirm({
      shippingCarrier,
      items: orders.map((order) => ({
        orderId: order.id,
        trackingNumber: (trackingNumbers[order.id] ?? '').trim(),
      })),
    })
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>{t('ordersBulkShipDialogTitle', { count: orders.length })}</DialogTitle>
            <DialogDescription>{t('ordersBulkShipDialogDescription')}</DialogDescription>
          </DialogHeader>

          <div className="my-4 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bulk-ship-carrier">{t('ordersShipDialogCarrierLabel')}</Label>
              <Select value={shippingCarrier} onValueChange={setShippingCarrier}>
                <SelectTrigger id="bulk-ship-carrier">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SHIPPING_CARRIERS.map((carrier) => (
                    <SelectItem key={carrier} value={carrier}>
                      {carrier}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <ul role="list" className="flex flex-col gap-3">
              {orders.map((order) => (
                <li key={order.id} className="flex flex-col gap-1.5">
                  <Label htmlFor={`bulk-ship-tracking-${order.id}`}>
                    {t('ordersBulkShipTrackingLabel', { id: order.id.slice(-8) })}
                  </Label>
                  <Input
                    id={`bulk-ship-tracking-${order.id}`}
                    value={trackingNumbers[order.id] ?? ''}
                    onChange={(event) =>
                      setTrackingNumbers((previous) => ({
                        ...previous,
                        [order.id]: event.target.value,
                      }))
                    }
                    placeholder={t('ordersShipDialogTrackingPlaceholder')}
                    required
                  />
                </li>
              ))}
            </ul>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              {t('ordersShipDialogCancel')}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {isPending
                ? t('ordersBulkShipSubmitting')
                : t('ordersBulkShipSubmit', { count: orders.length })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

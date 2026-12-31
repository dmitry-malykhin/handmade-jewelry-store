'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { BrandIllustration } from '@/components/shared/brand-illustration'

interface EmptyCartProps {
  popularRail?: ReactNode
}

export function EmptyCart({ popularRail }: EmptyCartProps) {
  const t = useTranslations('cartPage')

  return (
    <div>
      <div className="flex flex-col items-center justify-center gap-6 py-16 text-center">
        <BrandIllustration illustrationName="empty-cart" className="w-48 sm:w-60" />
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold text-foreground">{t('emptyTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('emptyDescription')}</p>
        </div>
        <Button asChild>
          <Link href="/">{t('continueShopping')}</Link>
        </Button>
      </div>
      {popularRail}
    </div>
  )
}

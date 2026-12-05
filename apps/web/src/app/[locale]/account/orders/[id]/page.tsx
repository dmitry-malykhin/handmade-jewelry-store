import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { OrderDetailView } from './_components/order-detail-view'

interface OrderDetailPageProps {
  params: Promise<{ locale: string; id: string }>
}

export async function generateMetadata({ params }: OrderDetailPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'account.orders' })

  return {
    title: t('detailMetaTitle'),
    robots: { index: false, follow: false },
  }
}

export default async function OrderDetailPage({ params }: OrderDetailPageProps) {
  const { locale, id } = await params
  setRequestLocale(locale)

  return (
    <section aria-labelledby="order-detail-heading" className="space-y-6">
      <OrderDetailView orderId={id} />
    </section>
  )
}

import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { ActivityLogTable } from './_components/activity-log-table'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin')
  return {
    title: `${t('activityTitle')} · ${t('panelTitle')}`,
    robots: { index: false, follow: false },
  }
}

export default function AdminActivityPage() {
  return (
    <section aria-labelledby="activity-heading">
      <ActivityLogTable />
    </section>
  )
}

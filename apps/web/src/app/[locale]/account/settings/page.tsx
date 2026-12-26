import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActiveSessionsCard } from './_components/active-sessions-card'
import { ChangePasswordForm } from './_components/change-password-form'
import { DataExportCard } from './_components/data-export-card'
import { DeleteAccountCard } from './_components/delete-account-card'
import { ProfileForm } from './_components/profile-form'

interface SettingsPageProps {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: SettingsPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'account.settings' })

  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    robots: { index: false, follow: false },
  }
}

export default async function SettingsPage({ params }: SettingsPageProps) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations({ locale, namespace: 'account.settings' })

  return (
    <section aria-labelledby="account-settings-heading" className="space-y-8">
      <div>
        <h2 id="account-settings-heading" className="text-2xl font-light">
          {t('title')}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{t('description')}</p>
      </div>

      <ProfileForm />
      <ChangePasswordForm />
      <ActiveSessionsCard />
      <DataExportCard />
      <DeleteAccountCard />
    </section>
  )
}

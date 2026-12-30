'use client'

import { useTranslations } from 'next-intl'
import { ErrorMessage } from '@/components/shared/error-message'

interface AdminErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

export default function AdminError({ error, reset }: AdminErrorProps) {
  const t = useTranslations('errors')

  return <ErrorMessage description={t('pageLoadError')} error={error} onRetry={reset} />
}

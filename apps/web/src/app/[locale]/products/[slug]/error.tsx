'use client'

import { useTranslations } from 'next-intl'
import { ErrorMessage } from '@/components/shared/error-message'

interface ProductErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

export default function ProductError({ error, reset }: ProductErrorProps) {
  const t = useTranslations('errors')

  return (
    <ErrorMessage description={t('productLoadError')} error={error} onRetry={reset} showHomeLink />
  )
}

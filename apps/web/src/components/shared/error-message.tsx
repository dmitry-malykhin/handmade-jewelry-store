'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { isServiceUnavailableError } from '@/lib/api/service-unavailable'

interface ErrorMessageProps {
  description?: string
  error?: unknown
  onRetry?: () => void
  showHomeLink?: boolean
}

export function ErrorMessage({
  description,
  error,
  onRetry,
  showHomeLink = false,
}: ErrorMessageProps) {
  const t = useTranslations('errors')
  const visibleDescription = isServiceUnavailableError(error)
    ? t('serviceUnavailable')
    : description

  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-4 py-16 text-center">
      <p className="text-lg font-semibold text-foreground">{t('somethingWentWrong')}</p>
      {visibleDescription && (
        <p className="max-w-sm text-sm text-muted-foreground">{visibleDescription}</p>
      )}
      <div className="flex gap-3">
        {onRetry && (
          <Button variant="default" onClick={onRetry}>
            {t('tryAgain')}
          </Button>
        )}
        {showHomeLink && (
          <Button variant="outline" asChild>
            <Link href="/">{t('goHome')}</Link>
          </Button>
        )}
      </div>
    </div>
  )
}

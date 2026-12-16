'use client'

import { useTranslations } from 'next-intl'
import { NewsletterForm } from '@/components/features/newsletter/newsletter-form'

interface ConfirmationNewsletterSignupProps {
  email: string
}

// #470: guest checkouts leave with no marketing consent on file — this is
// the only touchpoint where we have their email without asking again.
export function ConfirmationNewsletterSignup({ email }: ConfirmationNewsletterSignupProps) {
  const t = useTranslations('confirmationPage')

  return (
    <section aria-labelledby="confirmation-newsletter-heading">
      <h2
        id="confirmation-newsletter-heading"
        className="mb-2 font-display text-xl font-normal text-foreground"
      >
        {t('newsletterHeading')}
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">{t('newsletterIntro')}</p>
      <NewsletterForm variant="hero" initialEmail={email} />
    </section>
  )
}

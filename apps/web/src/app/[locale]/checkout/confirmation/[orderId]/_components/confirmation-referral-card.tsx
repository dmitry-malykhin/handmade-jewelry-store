'use client'

import { Gift } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { REFERRAL_DISCOUNT_CODE, REFERRAL_DISCOUNT_PERCENT } from '@/lib/referral/referral-discount'

// #470 MVP shortcut: one shared code (same convention as the WELCOME10 /
// newsletter codes) rather than a per-customer unique code with backend
// attribution. There is no automatic store-credit reward for the referrer —
// real referral tracking is tracked separately in a post-mvp issue.
export function ConfirmationReferralCard() {
  const t = useTranslations('confirmationPage')

  function handleCopy() {
    navigator.clipboard.writeText(REFERRAL_DISCOUNT_CODE).then(
      () => toast.success(t('referralCopySuccess')),
      () => {},
    )
  }

  async function handleShare() {
    const shareText = t('referralShareMessage', {
      code: REFERRAL_DISCOUNT_CODE,
      percent: REFERRAL_DISCOUNT_PERCENT,
    })

    if (navigator.share) {
      try {
        await navigator.share({ text: shareText })
      } catch {
        // User dismissed the native share sheet — not an error.
      }
      return
    }

    handleCopy()
  }

  return (
    <section
      aria-labelledby="confirmation-referral-heading"
      className="rounded-lg border border-border bg-accent/30 p-6"
    >
      <div className="flex items-start gap-3">
        <Gift className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2
            id="confirmation-referral-heading"
            className="font-display text-xl font-normal text-foreground"
          >
            {t('referralHeading')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('referralBody', { percent: REFERRAL_DISCOUNT_PERCENT })}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p
              aria-label={t('referralCodeAriaLabel', { code: REFERRAL_DISCOUNT_CODE })}
              className="inline-block rounded border border-dashed border-foreground px-3 py-1 font-mono text-base font-semibold tracking-widest text-foreground"
            >
              {REFERRAL_DISCOUNT_CODE}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
              {t('referralCopyButton')}
            </Button>
            <Button type="button" size="sm" onClick={handleShare}>
              {t('referralShareButton')}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

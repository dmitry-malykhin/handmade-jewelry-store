'use client'

import { useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'
import { CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { sendContactMessage } from '@/lib/api/contact'

interface ContactFormState {
  name: string
  email: string
  subject: string
  message: string
  website: string // honeypot
}

interface ContactFormErrors {
  name?: string
  email?: string
  subject?: string
  message?: string
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Must match RequireTurnstile('contact') on the API, which rejects tokens from other widgets.
const CONTACT_TURNSTILE_ACTION = 'contact'

export function ContactForm() {
  const t = useTranslations('contactPage')
  const locale = useLocale()
  // #577: the widget only appears once a site key is configured; until then the form
  // relies on the honeypot and the API rate limit, as before.
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const turnstileWidgetRef = useRef<TurnstileInstance | null>(null)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)

  const [formValues, setFormValues] = useState<ContactFormState>({
    name: '',
    email: '',
    subject: '',
    message: '',
    website: '',
  })
  const [fieldErrors, setFieldErrors] = useState<ContactFormErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isSuccess, setIsSuccess] = useState(false)

  function validateFields(values: ContactFormState): ContactFormErrors {
    const errors: ContactFormErrors = {}
    if (!values.name.trim()) errors.name = t('validationNameRequired')
    if (!EMAIL_REGEX.test(values.email)) errors.email = t('validationEmailInvalid')
    if (!values.subject.trim()) errors.subject = t('validationSubjectRequired')
    if (values.message.trim().length < 10) errors.message = t('validationMessageTooShort')
    return errors
  }

  function handleFieldChange(field: keyof ContactFormErrors, value: string) {
    setFormValues((prev) => ({ ...prev, [field]: value }))
    // Clear the error for this field as soon as the user edits it
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }))
    }
  }

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError(null)

    const errors = validateFields(formValues)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    if (turnstileSiteKey && !turnstileToken) {
      setSubmitError(t('captchaPending'))
      return
    }

    setIsSubmitting(true)

    try {
      await sendContactMessage({ ...formValues, turnstileToken: turnstileToken ?? undefined })
      setIsSuccess(true)
    } catch (error) {
      const isCaptchaRejected = error instanceof ApiError && error.status === 403
      setSubmitError(isCaptchaRejected ? t('captchaFailed') : t('errorGeneric'))
      // A Turnstile token is single-use, so every failed attempt needs a fresh one.
      setTurnstileToken(null)
      turnstileWidgetRef.current?.reset()
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleTurnstileSuccess(solvedToken: string) {
    setTurnstileToken(solvedToken)
    setSubmitError(null)
  }

  function handleTurnstileTokenLost() {
    setTurnstileToken(null)
  }

  if (isSuccess) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-card p-8 text-center">
        <CheckCircle className="size-12 text-green-500" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-foreground">{t('successTitle')}</h2>
          <p className="text-muted-foreground">{t('successMessage')}</p>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={t('heroTitle')}>
      <fieldset disabled={isSubmitting} className="space-y-5">
        <legend className="sr-only">{t('heroTitle')}</legend>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="contact-name">{t('fieldName')}</Label>
            <Input
              id="contact-name"
              type="text"
              autoComplete="name"
              placeholder={t('fieldNamePlaceholder')}
              value={formValues.name}
              onChange={(event) => handleFieldChange('name', event.target.value)}
              required
              aria-required="true"
              aria-invalid={!!fieldErrors.name}
              aria-describedby={fieldErrors.name ? 'contact-name-error' : undefined}
            />
            {fieldErrors.name && (
              <p id="contact-name-error" role="alert" className="text-sm text-destructive">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="contact-email">{t('fieldEmail')}</Label>
            <Input
              id="contact-email"
              type="email"
              autoComplete="email"
              placeholder={t('fieldEmailPlaceholder')}
              value={formValues.email}
              onChange={(event) => handleFieldChange('email', event.target.value)}
              required
              aria-required="true"
              aria-invalid={!!fieldErrors.email}
              aria-describedby={fieldErrors.email ? 'contact-email-error' : undefined}
            />
            {fieldErrors.email && (
              <p id="contact-email-error" role="alert" className="text-sm text-destructive">
                {fieldErrors.email}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="contact-subject">{t('fieldSubject')}</Label>
          <Input
            id="contact-subject"
            type="text"
            placeholder={t('fieldSubjectPlaceholder')}
            value={formValues.subject}
            onChange={(event) => handleFieldChange('subject', event.target.value)}
            required
            aria-required="true"
            aria-invalid={!!fieldErrors.subject}
            aria-describedby={fieldErrors.subject ? 'contact-subject-error' : undefined}
          />
          {fieldErrors.subject && (
            <p id="contact-subject-error" role="alert" className="text-sm text-destructive">
              {fieldErrors.subject}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="contact-message">{t('fieldMessage')}</Label>
          <Textarea
            id="contact-message"
            placeholder={t('fieldMessagePlaceholder')}
            value={formValues.message}
            onChange={(event) => handleFieldChange('message', event.target.value)}
            required
            aria-required="true"
            aria-invalid={!!fieldErrors.message}
            aria-describedby={fieldErrors.message ? 'contact-message-error' : undefined}
            className="min-h-36 resize-y"
            rows={5}
          />
          {fieldErrors.message && (
            <p id="contact-message-error" role="alert" className="text-sm text-destructive">
              {fieldErrors.message}
            </p>
          )}
        </div>

        {turnstileSiteKey && (
          <Turnstile
            ref={turnstileWidgetRef}
            siteKey={turnstileSiteKey}
            options={{ action: CONTACT_TURNSTILE_ACTION, language: locale, theme: 'auto' }}
            onSuccess={handleTurnstileSuccess}
            onExpire={handleTurnstileTokenLost}
            onError={handleTurnstileTokenLost}
          />
        )}

        {submitError !== null && (
          <p role="alert" className="text-sm text-destructive">
            {submitError}
          </p>
        )}

        <div
          aria-hidden="true"
          className="absolute left-[-9999px] top-auto h-0 w-0 overflow-hidden"
        >
          <label htmlFor="contact-website">Website (leave blank)</label>
          <input
            id="contact-website"
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={formValues.website}
            onChange={(event) =>
              setFormValues((prev) => ({ ...prev, website: event.target.value }))
            }
          />
        </div>

        <p className="text-xs text-muted-foreground">
          {t.rich('gdprNotice', {
            privacy: (chunks) => (
              <a href="/privacy" className="underline underline-offset-2 hover:text-foreground">
                {chunks}
              </a>
            ),
          })}
        </p>

        <Button type="submit" size="lg" disabled={isSubmitting}>
          {isSubmitting ? t('submitting') : t('submitButton')}
        </Button>
      </fieldset>
    </form>
  )
}

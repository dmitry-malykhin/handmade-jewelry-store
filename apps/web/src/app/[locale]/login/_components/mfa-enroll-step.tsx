'use client'

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { confirmMfaEnrollment, startMfaEnrollment } from '@/lib/api/auth'
import { classifyMfaError } from './mfa-error-message'

interface MfaEnrollStepProps {
  mfaToken: string
  onAuthenticated: (accessToken: string) => void
  onRestartSignIn: () => void
}

export function MfaEnrollStep({ mfaToken, onAuthenticated, onRestartSignIn }: MfaEnrollStepProps) {
  const t = useTranslations('auth')
  const [enteredCode, setEnteredCode] = useState('')

  const startMutation = useMutation({ mutationFn: () => startMfaEnrollment(mfaToken) })
  const confirmMutation = useMutation({
    mutationFn: (code: string) => confirmMfaEnrollment(mfaToken, code),
  })

  const failedMutation = confirmMutation.isError
    ? confirmMutation
    : startMutation.isError
      ? startMutation
      : null
  const errorKind = failedMutation ? classifyMfaError(failedMutation.error) : null

  function handleConfirmSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    confirmMutation.mutate(enteredCode.trim())
  }

  function handleStartEnrollment() {
    startMutation.mutate()
  }

  function handleRecoveryCodesSaved() {
    if (confirmMutation.data) onAuthenticated(confirmMutation.data.accessToken)
  }

  const errorMessage = errorKind !== null && (
    <p role="alert" className="text-sm text-destructive">
      {errorKind === 'invalidCode' && t('mfaErrorInvalidCode')}
      {errorKind === 'expired' && t('mfaErrorExpired')}
      {errorKind === 'generic' && t('errorGeneric')}
    </p>
  )

  if (errorKind === 'expired') {
    return (
      <section aria-labelledby="mfa-enroll-heading" className="space-y-4">
        <h2 id="mfa-enroll-heading" className="text-lg font-medium text-foreground">
          {t('mfaEnrollTitle')}
        </h2>
        {errorMessage}
        <Button type="button" className="w-full" onClick={onRestartSignIn}>
          {t('mfaBackToSignIn')}
        </Button>
      </section>
    )
  }

  // Shown once: the API never returns these codes again.
  if (confirmMutation.data) {
    return (
      <section aria-labelledby="mfa-recovery-heading" className="space-y-4">
        <h2 id="mfa-recovery-heading" className="text-lg font-medium text-foreground">
          {t('mfaRecoveryCodesTitle')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('mfaRecoveryCodesDescription')}</p>
        <ul
          role="list"
          aria-label={t('mfaRecoveryCodesListLabel')}
          className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted p-4 font-mono text-sm text-foreground"
        >
          {confirmMutation.data.recoveryCodes.map((recoveryCode) => (
            <li key={recoveryCode}>{recoveryCode}</li>
          ))}
        </ul>
        <Button type="button" className="w-full" onClick={handleRecoveryCodesSaved}>
          {t('mfaRecoveryCodesSaved')}
        </Button>
      </section>
    )
  }

  if (!startMutation.data) {
    return (
      <section aria-labelledby="mfa-enroll-heading" className="space-y-4">
        <h2 id="mfa-enroll-heading" className="text-lg font-medium text-foreground">
          {t('mfaEnrollTitle')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('mfaEnrollDescription')}</p>
        {errorMessage}
        <Button
          type="button"
          className="w-full"
          onClick={handleStartEnrollment}
          disabled={startMutation.isPending}
        >
          {startMutation.isPending ? t('mfaEnrollStarting') : t('mfaEnrollStart')}
        </Button>
      </section>
    )
  }

  return (
    <form onSubmit={handleConfirmSubmit} noValidate aria-label={t('mfaEnrollTitle')}>
      <fieldset disabled={confirmMutation.isPending} className="space-y-4">
        <legend className="text-lg font-medium text-foreground">{t('mfaEnrollTitle')}</legend>
        <p className="text-sm text-muted-foreground">{t('mfaEnrollScanInstruction')}</p>

        <figure className="flex flex-col items-center gap-3">
          {/* Fixed dark-on-white on purpose: scanners read inverted (dark-theme) codes poorly. */}
          <QRCodeSVG
            value={startMutation.data.otpauthUri}
            size={192}
            marginSize={4}
            level="M"
            title={t('mfaEnrollQrTitle')}
          />
          <figcaption className="text-center text-sm text-muted-foreground">
            {t('mfaEnrollManualKeyLabel')}{' '}
            <code className="break-all font-mono text-foreground">
              {startMutation.data.manualEntryKey}
            </code>
          </figcaption>
        </figure>

        <div className="space-y-2">
          <Label htmlFor="mfa-enroll-code">{t('mfaCodeLabel')}</Label>
          <Input
            id="mfa-enroll-code"
            value={enteredCode}
            onChange={(event) => setEnteredCode(event.target.value)}
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={8}
            required
            aria-required="true"
          />
        </div>

        {errorMessage}

        <Button type="submit" className="w-full" disabled={enteredCode.trim().length === 0}>
          {confirmMutation.isPending ? t('mfaEnrollConfirming') : t('mfaEnrollConfirm')}
        </Button>
      </fieldset>
    </form>
  )
}

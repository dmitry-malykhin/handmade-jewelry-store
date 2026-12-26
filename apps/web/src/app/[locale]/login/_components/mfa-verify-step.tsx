'use client'

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { verifyMfaSecondFactor, type SecondFactor } from '@/lib/api/auth'
import { classifyMfaError } from './mfa-error-message'

interface MfaVerifyStepProps {
  mfaToken: string
  onAuthenticated: (accessToken: string) => void
  onRestartSignIn: () => void
}

export function MfaVerifyStep({ mfaToken, onAuthenticated, onRestartSignIn }: MfaVerifyStepProps) {
  const t = useTranslations('auth')
  const [isRecoveryMode, setIsRecoveryMode] = useState(false)
  const [enteredCode, setEnteredCode] = useState('')

  const verifyMutation = useMutation({
    mutationFn: (secondFactor: SecondFactor) => verifyMfaSecondFactor(mfaToken, secondFactor),
    onSuccess: (tokens) => onAuthenticated(tokens.accessToken),
  })

  const errorKind = verifyMutation.isError ? classifyMfaError(verifyMutation.error) : null

  function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedCode = enteredCode.trim()
    verifyMutation.mutate(isRecoveryMode ? { recoveryCode: trimmedCode } : { code: trimmedCode })
  }

  function handleToggleRecoveryMode() {
    setIsRecoveryMode((prev) => !prev)
    setEnteredCode('')
    verifyMutation.reset()
  }

  const inputId = isRecoveryMode ? 'mfa-recovery-code' : 'mfa-code'

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={t('mfaVerifyTitle')}>
      <fieldset disabled={verifyMutation.isPending} className="space-y-4">
        <legend className="text-lg font-medium text-foreground">{t('mfaVerifyTitle')}</legend>
        <p className="text-sm text-muted-foreground">
          {isRecoveryMode ? t('mfaRecoveryCodeDescription') : t('mfaVerifyDescription')}
        </p>

        <div className="space-y-2">
          <Label htmlFor={inputId}>
            {isRecoveryMode ? t('mfaRecoveryCodeLabel') : t('mfaCodeLabel')}
          </Label>
          <Input
            id={inputId}
            value={enteredCode}
            onChange={(event) => setEnteredCode(event.target.value)}
            autoComplete={isRecoveryMode ? 'off' : 'one-time-code'}
            inputMode={isRecoveryMode ? 'text' : 'numeric'}
            maxLength={isRecoveryMode ? 16 : 8}
            required
            aria-required="true"
          />
        </div>

        {errorKind !== null && (
          <p role="alert" className="text-sm text-destructive">
            {errorKind === 'invalidCode' && t('mfaErrorInvalidCode')}
            {errorKind === 'expired' && t('mfaErrorExpired')}
            {errorKind === 'generic' && t('errorGeneric')}
          </p>
        )}

        {errorKind === 'expired' ? (
          <Button type="button" className="w-full" onClick={onRestartSignIn}>
            {t('mfaBackToSignIn')}
          </Button>
        ) : (
          <Button type="submit" className="w-full" disabled={enteredCode.trim().length === 0}>
            {verifyMutation.isPending ? t('mfaVerifySubmitting') : t('mfaVerifySubmit')}
          </Button>
        )}

        <Button type="button" variant="link" className="w-full" onClick={handleToggleRecoveryMode}>
          {isRecoveryMode ? t('mfaUseAuthenticatorCode') : t('mfaUseRecoveryCode')}
        </Button>
      </fieldset>
    </form>
  )
}

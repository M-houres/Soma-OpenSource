import { ArrowLeft, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { errorCodeOf } from './somaAuthError'

import type { SomaCommerceLoginResult } from '../../../../shared/soma-commerce'

const isPhoneValid = (phone: string): boolean => phone.trim().length >= 5
const isCodeValid = (code: string): boolean => /^\d{6}$/u.test(code)

const recoveryRequestErrorMessage = (
  error: unknown,
  t: ReturnType<typeof useTranslation>['t']
): string => {
  const code = errorCodeOf(error)
  if (code === 'soma-commerce-sms-not-configured') {
    return t('SMS delivery is not configured. Contact the administrator.')
  }
  if (code === 'soma-commerce-sms-send-failed') {
    return t('The verification code could not be sent. Try again later.')
  }
  if (code === 'soma-commerce-rate-limited') {
    return t('Too many code requests. Wait a moment and try again.')
  }
  if (code === 'soma-commerce-unavailable') {
    return t('The verification code could not be sent. Check your connection and try again.')
  }
  if (code === 'soma-commerce-invalid-code') {
    return t('The recovery code is invalid or has expired.')
  }
  return t('The Soma operations service is temporarily unavailable. Try again later.')
}

const recoveryCompleteErrorMessage = (
  error: unknown,
  t: ReturnType<typeof useTranslation>['t']
): string => {
  const code = errorCodeOf(error)
  if (code === 'soma-commerce-invalid-code') {
    return t('The verification code is incorrect or has expired. Request a new code and try again.')
  }
  if (code === 'soma-commerce-rate-limited') {
    return t('Too many attempts. Wait a moment and try again.')
  }
  if (code === 'soma-commerce-unavailable') {
    return t('Sign-in is temporarily unavailable. Check your connection and try again.')
  }
  if (code === 'soma-commerce-sms-not-configured') {
    return t('SMS delivery is not configured. Contact the administrator.')
  }
  if (code === 'soma-commerce-sms-send-failed') {
    return t('The verification code could not be sent. Try again later.')
  }
  return t('The Soma operations service is temporarily unavailable. Try again later.')
}

export const SomaPhoneRecoveryForm = ({
  onAuthenticated,
  onCancel
}: {
  onAuthenticated: (result: SomaCommerceLoginResult) => void | Promise<void>
  onCancel: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const [recoveryCode, setRecoveryCode] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'request' | 'confirm'>('request')
  const [busy, setBusy] = useState<'code' | 'complete'>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()

  const requestCode = async (): Promise<void> => {
    if (!recoveryCode.trim() || !isPhoneValid(phone) || busy !== undefined) return
    setBusy('code')
    setError(undefined)
    setNotice(undefined)
    try {
      const result = await window.api.somaCommerce.requestRecoveryCode({
        recoveryCode: recoveryCode.trim(),
        phone: phone.trim()
      })
      setStep('confirm')
      setNotice(
        t('The verification code was sent. It expires in {{seconds}} seconds.', {
          seconds: result.expiresInSeconds
        })
      )
    } catch (error) {
      setError(recoveryRequestErrorMessage(error, t))
    } finally {
      setBusy(undefined)
    }
  }

  const complete = async (): Promise<void> => {
    if (!isCodeValid(code) || busy !== undefined) return
    setBusy('complete')
    setError(undefined)
    try {
      const result = await window.api.somaCommerce.completeRecovery({
        recoveryCode: recoveryCode.trim(),
        phone: phone.trim(),
        code: code.trim()
      })
      await onAuthenticated(result)
    } catch (error) {
      setError(recoveryCompleteErrorMessage(error, t))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void (step === 'request' ? requestCode() : complete())
      }}
    >
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      ) : null}

      <div>
        <label className="block text-xs font-medium text-text-200" htmlFor="soma-recovery-code">
          {t('Recovery code')}
        </label>
        <Input
          id="soma-recovery-code"
          className="mt-1.5 h-10 font-mono"
          value={recoveryCode}
          onChange={(event) => setRecoveryCode(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={step === 'confirm'}
          data-testid="soma-recovery-code"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-text-200" htmlFor="soma-recovery-phone">
          {t('New phone number')}
        </label>
        <Input
          id="soma-recovery-phone"
          className="mt-1.5 h-10"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          autoComplete="tel"
          inputMode="tel"
          disabled={step === 'confirm'}
          data-testid="soma-recovery-phone"
        />
      </div>

      {step === 'confirm' ? (
        <div>
          <label className="block text-xs font-medium text-text-200" htmlFor="soma-recovery-sms">
            {t('Verification code')}
          </label>
          <Input
            id="soma-recovery-sms"
            className="mt-1.5 h-10"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/gu, '').slice(0, 6))}
            autoComplete="one-time-code"
            inputMode="numeric"
            placeholder={t('Six-digit code')}
            data-testid="soma-recovery-sms"
          />
        </div>
      ) : null}

      <Button
        type="submit"
        className="h-10 w-full text-sm"
        disabled={
          busy !== undefined ||
          !recoveryCode.trim() ||
          !isPhoneValid(phone) ||
          (step === 'confirm' && !isCodeValid(code))
        }
        data-testid="soma-recovery-submit"
      >
        {busy === 'code' || busy === 'complete' ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : step === 'request' ? (
          t('Send code')
        ) : (
          t('Recover account')
        )}
      </Button>

      <Button type="button" variant="ghost" className="h-9 w-full text-xs" onClick={onCancel}>
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {t('Back to sign in')}
      </Button>
    </form>
  )
}

import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SomaPhoneRecoveryForm } from './SomaPhoneRecoveryForm'
import { useSomaPublicConfig } from './soma-public-config-context'
import { errorCodeOf, messageOf } from './somaAuthError'

import type { SomaCommerceLoginResult } from '../../../../shared/soma-commerce'

const isPhoneValid = (phone: string): boolean => phone.trim().length >= 5
const isCodeValid = (code: string): boolean => /^\d{6}$/u.test(code)

const signInErrorMessage = (error: unknown, t: ReturnType<typeof useTranslation>['t']): string => {
  const code = errorCodeOf(error)
  if (code === 'soma-commerce-sms-not-configured') {
    return t('SMS sign-in is not configured. Contact the administrator.')
  }
  if (code === 'soma-commerce-invalid-code') {
    return t('The verification code is incorrect or has expired. Request a new code and try again.')
  }
  if (code === 'soma-commerce-rate-limited') {
    return t('Too many attempts. Wait a moment and try again.')
  }
  if (code === 'soma-commerce-unavailable') {
    return t('Sign-in is temporarily unavailable. Check your connection and try again.')
  }
  if (code === 'soma-commerce-sms-send-failed') {
    return t('The verification code could not be sent. Try again later.')
  }
  const message = messageOf(error).trim()
  if (!message) return t('Sign-in failed. Check the verification code and try again.')
  if (/\b429\b|too many (?:requests?|attempts)|rate limit/iu.test(message)) {
    return t('Too many attempts. Wait a moment and try again.')
  }
  if (/fetch failed|failed to fetch|network|econnrefused|enotfound|timed? out/iu.test(message)) {
    return t('Sign-in is temporarily unavailable. Check your connection and try again.')
  }
  if (/\b401\b|unauthori[sz]ed|session expired|expired token/iu.test(message)) {
    return t('The verification code is incorrect or has expired. Request a new code and try again.')
  }
  if (/\b5\d\d\b|internal server error|bad gateway|service unavailable/iu.test(message)) {
    return t('Sign-in is temporarily unavailable. Check your connection and try again.')
  }
  return t('Sign-in failed. Check the verification code and try again.')
}

const codeRequestErrorMessage = (
  error: unknown,
  t: ReturnType<typeof useTranslation>['t']
): string => {
  const code = errorCodeOf(error)
  if (code === 'soma-commerce-sms-not-configured') {
    return t('SMS sign-in is not configured. Contact the administrator.')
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
  const message = messageOf(error).trim()
  if (/\b429\b|too many (?:requests?|attempts)|rate limit/iu.test(message)) {
    return t('Too many code requests. Wait a moment and try again.')
  }
  if (/fetch failed|failed to fetch|network|econnrefused|enotfound|timed? out/iu.test(message)) {
    return t('The verification code could not be sent. Check your connection and try again.')
  }
  return t('The verification code could not be sent. Check your connection and try again.')
}

export const SomaPhoneSignInForm = ({
  onAuthenticated,
  autoFocus = false,
  submitDisabled = false,
  beforeSubmit
}: {
  onAuthenticated: (result: SomaCommerceLoginResult) => void | Promise<void>
  autoFocus?: boolean
  submitDisabled?: boolean
  beforeSubmit?: React.ReactNode
}): React.JSX.Element => {
  const { t } = useTranslation()
  const { config } = useSomaPublicConfig()
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'code' | 'login'>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [resendSeconds, setResendSeconds] = useState(0)
  const [mode, setMode] = useState<'login' | 'recovery'>('login')

  useEffect(() => {
    if (resendSeconds <= 0) return
    const timer = window.setInterval(() => {
      setResendSeconds((seconds) => Math.max(0, seconds - 1))
    }, 1_000)
    return () => window.clearInterval(timer)
  }, [resendSeconds])

  const requestCode = async (): Promise<void> => {
    if (!isPhoneValid(phone) || busy !== undefined) return
    setBusy('code')
    setError(undefined)
    setNotice(undefined)
    try {
      const result = await window.api.somaCommerce.requestPhoneCode(phone.trim())
      setNotice(
        t('The verification code was sent. It expires in {{seconds}} seconds.', {
          seconds: result.expiresInSeconds
        })
      )
      setResendSeconds(result.resendInSeconds > 0 ? result.resendInSeconds : 60)
    } catch (requestError) {
      setError(codeRequestErrorMessage(requestError, t))
    } finally {
      setBusy(undefined)
    }
  }

  const signIn = async (): Promise<void> => {
    if (!isPhoneValid(phone) || !isCodeValid(code) || busy !== undefined) return
    setBusy('login')
    setError(undefined)
    setNotice(undefined)
    try {
      const result = await window.api.somaCommerce.verifyPhoneCode({
        phone: phone.trim(),
        code: code.trim(),
        ...(config?.site.termsVersion
          ? {
              termsVersion: config.site.termsVersion,
              privacyVersion: config.site.privacyVersion
            }
          : {})
      })
      await onAuthenticated(result)
    } catch (loginError) {
      setError(signInErrorMessage(loginError, t))
    } finally {
      setBusy(undefined)
    }
  }

  if (mode === 'recovery') {
    return (
      <SomaPhoneRecoveryForm onAuthenticated={onAuthenticated} onCancel={() => setMode('login')} />
    )
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void signIn()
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
        <label className="block text-xs font-medium text-text-200" htmlFor="soma-login-phone">
          {t('Phone number')}
        </label>
        <Input
          id="soma-login-phone"
          className="mt-1.5 h-10"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          autoComplete="tel"
          inputMode="tel"
          autoFocus={autoFocus}
          placeholder={t('Enter your phone number')}
          data-testid="soma-login-phone"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-text-200" htmlFor="soma-login-code">
          {t('Verification code')}
        </label>
        <div className="mt-1.5 flex gap-2">
          <Input
            id="soma-login-code"
            className="h-10"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/gu, '').slice(0, 6))}
            autoComplete="one-time-code"
            inputMode="numeric"
            placeholder={t('Six-digit code')}
            data-testid="soma-login-code"
          />
          <Button
            type="button"
            variant="outline"
            className="h-10 shrink-0 text-xs"
            disabled={busy !== undefined || !isPhoneValid(phone) || resendSeconds > 0}
            onClick={() => void requestCode()}
            data-testid="soma-login-send-code"
          >
            {busy === 'code' ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : resendSeconds > 0 ? (
              t('Retry in {{seconds}}s', { seconds: resendSeconds })
            ) : (
              t('Send code')
            )}
          </Button>
        </div>
      </div>

      {beforeSubmit}

      <Button
        type="submit"
        className="h-10 w-full text-sm disabled:bg-bg-300 disabled:text-text-300 disabled:opacity-100"
        disabled={
          busy !== undefined || !isPhoneValid(phone) || !isCodeValid(code) || submitDisabled
        }
        data-testid="soma-login-submit"
      >
        {busy === 'login' ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          t('Sign in')
        )}
      </Button>

      <Button
        type="button"
        variant="ghost"
        className="h-8 w-full text-xs text-text-300"
        onClick={() => setMode('recovery')}
        data-testid="soma-login-recovery"
      >
        {t('Lost access to your phone number?')}
      </Button>
    </form>
  )
}

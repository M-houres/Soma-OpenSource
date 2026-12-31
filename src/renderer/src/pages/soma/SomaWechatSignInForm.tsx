import { LoaderCircle, QrCode } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type {
  SomaCommerceLoginResult,
  SomaCommerceWechatChallenge
} from '../../../../shared/soma-commerce'
import { useSomaPublicConfig } from './soma-public-config-context'
import { errorCodeOf, messageOf } from './somaAuthError'

const isPhoneValid = (phone: string): boolean => phone.trim().length >= 5
const isCodeValid = (code: string): boolean => /^\d{6}$/u.test(code)

const wechatErrorMessage = (error: unknown, t: ReturnType<typeof useTranslation>['t']): string => {
  const code = errorCodeOf(error)
  if (code === 'soma-commerce-unavailable') {
    return t('WeChat QR login is unavailable. Use phone sign-in or contact support.')
  }
  if (code === 'soma-commerce-invalid-code') {
    return t('The verification code is incorrect or has expired. Request a new code.')
  }
  if (code === 'soma-commerce-rate-limited') {
    return t('Too many attempts. Wait a moment and try again.')
  }
  const message = messageOf(error).trim()
  if (/wechat_identity_in_use|already linked/iu.test(message)) {
    return t('This WeChat account is already linked to another Soma account.')
  }
  return t('WeChat sign-in could not be completed. Try again.')
}

export const SomaWechatSignInForm = ({
  onAuthenticated,
  onCancel,
  submitDisabled
}: {
  onAuthenticated: (result: SomaCommerceLoginResult) => void | Promise<void>
  onCancel: () => void
  submitDisabled: boolean
}): React.JSX.Element => {
  const { t } = useTranslation()
  const { config } = useSomaPublicConfig()
  const [challenge, setChallenge] = useState<SomaCommerceWechatChallenge>()
  const [phase, setPhase] = useState<'starting' | 'waiting' | 'binding' | 'expired'>('starting')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'code' | 'binding'>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [resendSeconds, setResendSeconds] = useState(0)
  const started = useRef(false)

  const start = async (): Promise<void> => {
    if (submitDisabled) return
    started.current = true
    setPhase('starting')
    setError(undefined)
    setNotice(undefined)
    try {
      const next = await window.api.somaCommerce.startWechatLogin({
        ...(config?.site.termsVersion
          ? {
              termsVersion: config.site.termsVersion,
              privacyVersion: config.site.privacyVersion
            }
          : {})
      })
      setChallenge(next)
      setPhase('waiting')
      window.open(next.authUrl, '_blank', 'noopener,noreferrer')
    } catch (startError) {
      setError(wechatErrorMessage(startError, t))
      setPhase('expired')
    }
  }

  useEffect(() => {
    if (started.current || submitDisabled) return
    started.current = true
    void start()
  })

  useEffect(() => {
    if (resendSeconds <= 0) return
    const timer = window.setInterval(() => {
      setResendSeconds((seconds) => Math.max(0, seconds - 1))
    }, 1_000)
    return () => window.clearInterval(timer)
  }, [resendSeconds])

  useEffect(() => {
    if (!challenge || phase !== 'waiting') return
    let cancelled = false
    let timer: number | undefined

    const poll = async (): Promise<void> => {
      try {
        const result = await window.api.somaCommerce.pollWechatLogin(challenge.challengeId)
        if (cancelled) return
        if (result.status === 'complete') {
          await onAuthenticated({
            account: result.account,
            isNewUser: result.isNewUser,
            trialPointsGranted: result.trialPointsGranted
          })
          return
        }
        if (result.status === 'needs_phone') {
          setPhase('binding')
          return
        }
        if (result.status === 'expired') {
          setPhase('expired')
          setError(t('QR code expired. Start again.'))
          return
        }
        timer = window.setTimeout(() => void poll(), 1_500)
      } catch (pollError) {
        if (cancelled) return
        setPhase('expired')
        setError(wechatErrorMessage(pollError, t))
      }
    }

    timer = window.setTimeout(() => void poll(), 800)
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [challenge, onAuthenticated, phase, t])

  const requestCode = async (): Promise<void> => {
    if (!challenge || !isPhoneValid(phone) || busy !== undefined) return
    setBusy('code')
    setError(undefined)
    setNotice(undefined)
    try {
      const result = await window.api.somaCommerce.requestWechatBindingCode({
        challengeId: challenge.challengeId,
        phone: phone.trim()
      })
      setNotice(
        t('The verification code was sent. It expires in {{seconds}} seconds.', {
          seconds: result.expiresInSeconds
        })
      )
      setResendSeconds(result.resendInSeconds > 0 ? result.resendInSeconds : 60)
    } catch (requestError) {
      setError(wechatErrorMessage(requestError, t))
    } finally {
      setBusy(undefined)
    }
  }

  const completeBinding = async (): Promise<void> => {
    if (!challenge || !isPhoneValid(phone) || !isCodeValid(code) || busy !== undefined) return
    setBusy('binding')
    setError(undefined)
    setNotice(undefined)
    try {
      const result = await window.api.somaCommerce.completeWechatBinding({
        challengeId: challenge.challengeId,
        phone: phone.trim(),
        code: code.trim()
      })
      await onAuthenticated(result)
    } catch (bindingError) {
      setError(wechatErrorMessage(bindingError, t))
    } finally {
      setBusy(undefined)
    }
  }

  if (phase === 'binding') {
    return (
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void completeBinding()
        }}
      >
        <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 text-xs leading-5 text-text-200">
          {t('Your WeChat account is verified. Bind your phone number once to continue.')}
        </div>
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
          <label className="block text-xs font-medium text-text-200" htmlFor="soma-wechat-phone">
            {t('Phone number')}
          </label>
          <Input
            id="soma-wechat-phone"
            className="mt-1.5 h-10"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel"
            inputMode="tel"
            placeholder={t('Enter your phone number')}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-text-200" htmlFor="soma-wechat-code">
            {t('Verification code')}
          </label>
          <div className="mt-1.5 flex gap-2">
            <Input
              id="soma-wechat-code"
              className="h-10"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/gu, '').slice(0, 6))}
              autoComplete="one-time-code"
              inputMode="numeric"
              placeholder={t('Six-digit code')}
            />
            <Button
              type="button"
              variant="outline"
              className="h-10 shrink-0 text-xs"
              disabled={busy !== undefined || !isPhoneValid(phone) || resendSeconds > 0}
              onClick={() => void requestCode()}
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
        <Button
          type="submit"
          className="h-10 w-full text-sm"
          disabled={
            busy !== undefined || !isPhoneValid(phone) || !isCodeValid(code) || submitDisabled
          }
        >
          {busy === 'binding' ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            t('Bind and sign in')
          )}
        </Button>
      </form>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border-300 bg-bg-100/45 p-4 text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-xl border border-primary/15 bg-primary/5 text-primary">
          {phase === 'starting' || phase === 'waiting' ? (
            <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
          ) : (
            <QrCode className="size-6" aria-hidden="true" />
          )}
        </div>
        <p className="mt-3 text-[13px] font-medium text-text-000">
          {phase === 'waiting' ? t('Waiting for WeChat confirmation…') : t('WeChat QR sign in')}
        </p>
        <p className="mt-1.5 text-xs leading-5 text-text-300">
          {t('Scan the QR code in your browser with WeChat.')}
        </p>
        {challenge && phase !== 'expired' ? (
          <Button
            type="button"
            variant="outline"
            className="mt-3 h-9 text-xs"
            onClick={() => window.open(challenge.authUrl, '_blank', 'noopener,noreferrer')}
          >
            {t('Open QR code')}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
      {phase === 'expired' ? (
        <Button
          type="button"
          className="h-10 w-full text-sm"
          disabled={submitDisabled}
          onClick={() => {
            started.current = false
            void start()
          }}
        >
          {t('Try WeChat again')}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        className="h-8 w-full text-xs text-text-300"
        onClick={onCancel}
      >
        {t('Use phone sign-in')}
      </Button>
    </div>
  )
}

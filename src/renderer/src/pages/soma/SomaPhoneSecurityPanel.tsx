import { Check, Copy, KeyRound, LoaderCircle, Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import type { SomaCommerceRecoveryCodeStatus } from '../../../../shared/soma-commerce'

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const isCodeValid = (code: string): boolean => /^\d{6}$/u.test(code)

const formatDate = (value: string, locale: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(locale)
}

export const SomaPhoneSecurityPanel = ({
  currentPhone,
  showChangePhone = true
}: {
  currentPhone: string
  showChangePhone?: boolean
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [currentCode, setCurrentCode] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newCode, setNewCode] = useState('')
  const [recoveryStatus, setRecoveryStatus] = useState<SomaCommerceRecoveryCodeStatus>()
  const [issuedCode, setIssuedCode] = useState<string>()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    void window.api.somaCommerce
      .getRecoveryCodeStatus()
      .then((status) => {
        if (!cancelled) setRecoveryStatus(status)
      })
      .catch(() => {
        if (!cancelled) setRecoveryStatus(undefined)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const sendCode = async (purpose: 'old_phone' | 'new_phone'): Promise<void> => {
    if (busy) return
    setBusy(purpose)
    setError(undefined)
    setNotice(undefined)
    try {
      const result = await window.api.somaCommerce.requestPhoneChangeCode({
        phone: purpose === 'old_phone' ? currentPhone : newPhone.trim(),
        purpose
      })
      setNotice(
        t('The verification code was sent. It expires in {{seconds}} seconds.', {
          seconds: result.expiresInSeconds
        })
      )
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy(undefined)
    }
  }

  const changePhone = async (): Promise<void> => {
    if (busy || !isCodeValid(currentCode) || !isCodeValid(newCode) || !newPhone.trim()) return
    setBusy('change')
    setError(undefined)
    setNotice(undefined)
    try {
      await window.api.somaCommerce.changePhone({
        currentPhoneCode: currentCode.trim(),
        newPhone: newPhone.trim(),
        newPhoneCode: newCode.trim()
      })
      setCurrentCode('')
      setNewCode('')
      setNewPhone('')
      setNotice(t('The phone number changed. Other devices were signed out.'))
    } catch (changeError) {
      setError(messageOf(changeError))
    } finally {
      setBusy(undefined)
    }
  }

  const generateRecoveryCode = async (): Promise<void> => {
    if (busy) return
    setBusy('recovery')
    setError(undefined)
    setNotice(undefined)
    setCopied(false)
    try {
      const issued = await window.api.somaCommerce.issueRecoveryCode()
      setIssuedCode(issued.code)
      setRecoveryStatus({ active: true, createdAt: issued.createdAt })
    } catch (issueError) {
      setError(messageOf(issueError))
    } finally {
      setBusy(undefined)
    }
  }

  const copyRecoveryCode = async (): Promise<void> => {
    if (!issuedCode) return
    try {
      await navigator.clipboard.writeText(issuedCode)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      ) : null}

      {showChangePhone ? (
        <div className="rounded-[14px] border border-border-300/80 bg-bg-000 p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-text-000">
            <Smartphone className="size-3.5 text-primary" aria-hidden="true" />
            {t('Change phone number')}
          </h3>
          <p className="mt-1 max-w-[64ch] text-xs leading-5 text-text-300">
            {t('Codes go to both numbers. All other devices are signed out after the change.')}
          </p>

          <div className="mt-3 space-y-3">
            <div>
              <label
                className="block text-xs font-medium text-text-200"
                htmlFor="soma-phone-current-code"
              >
                {t('Current phone code')}
              </label>
              <div className="mt-1.5 flex gap-2">
                <Input
                  id="soma-phone-current-code"
                  className="h-9"
                  value={currentCode}
                  onChange={(event) =>
                    setCurrentCode(event.target.value.replace(/\D/gu, '').slice(0, 6))
                  }
                  inputMode="numeric"
                  autoComplete="one-time-code"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 text-xs"
                  disabled={Boolean(busy)}
                  onClick={() => void sendCode('old_phone')}
                >
                  {busy === 'old_phone' ? (
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    t('Send a code to the current number')
                  )}
                </Button>
              </div>
            </div>

            <div>
              <label
                className="block text-xs font-medium text-text-200"
                htmlFor="soma-phone-new-number"
              >
                {t('New phone number')}
              </label>
              <Input
                id="soma-phone-new-number"
                className="mt-1.5 h-9"
                value={newPhone}
                onChange={(event) => setNewPhone(event.target.value)}
                autoComplete="tel"
                inputMode="tel"
              />
            </div>

            <div>
              <label
                className="block text-xs font-medium text-text-200"
                htmlFor="soma-phone-new-code"
              >
                {t('New phone code')}
              </label>
              <div className="mt-1.5 flex gap-2">
                <Input
                  id="soma-phone-new-code"
                  className="h-9"
                  value={newCode}
                  onChange={(event) =>
                    setNewCode(event.target.value.replace(/\D/gu, '').slice(0, 6))
                  }
                  inputMode="numeric"
                  autoComplete="one-time-code"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 text-xs"
                  disabled={Boolean(busy) || newPhone.trim().length < 5}
                  onClick={() => void sendCode('new_phone')}
                >
                  {busy === 'new_phone' ? (
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    t('Send a code to the new number')
                  )}
                </Button>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={
                Boolean(busy) ||
                !isCodeValid(currentCode) ||
                !isCodeValid(newCode) ||
                !newPhone.trim()
              }
              onClick={() => void changePhone()}
            >
              {busy === 'change' ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                t('Confirm phone change')
              )}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="rounded-[14px] border border-border-300/80 bg-bg-000 p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-text-000">
          <KeyRound className="size-3.5 text-primary" aria-hidden="true" />
          {t('Recovery code')}
        </h3>
        <p className="mt-1 max-w-[64ch] text-xs leading-5 text-text-300">
          {t(
            'Recovery code lets you sign in with a new number if you lose the old one. It is shown once; generating a new code revokes the old one.'
          )}
        </p>

        {recoveryStatus?.active && !issuedCode ? (
          <p className="mt-2 text-xs text-text-200">
            {t('Recovery code active since {{date}}', {
              date: formatDate(recoveryStatus.createdAt ?? '', i18n.language)
            })}
          </p>
        ) : !issuedCode ? (
          <p className="mt-2 text-xs text-text-300">{t('No recovery code yet.')}</p>
        ) : null}

        {issuedCode ? (
          <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <p className="text-xs text-text-200">
              {t('Copy this code now. It is not shown again.')}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 break-all font-mono text-sm text-text-000">{issuedCode}</code>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void copyRecoveryCode()}
              >
                {copied ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5" aria-hidden="true" />
                )}
                {copied ? t('Copied') : t('Copy')}
              </Button>
            </div>
          </div>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          disabled={Boolean(busy)}
          onClick={() => void generateRecoveryCode()}
        >
          {busy === 'recovery' ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            t('Generate recovery code')
          )}
        </Button>
      </div>
    </div>
  )
}

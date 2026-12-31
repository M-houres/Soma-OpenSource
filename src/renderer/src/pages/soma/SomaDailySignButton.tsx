import { CalendarCheck2, Check, LoaderCircle, Sparkles, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import type {
  SomaCommerceDailySignResult,
  SomaCommerceDailySignStatus
} from '../../../../shared/soma-commerce'
import { emitSomaAccountBalanceChanged, SOMA_ACCOUNT_CHANGED_EVENT } from './soma-account-events'
import { somaCommerceOperationsError } from './soma-commerce-errors'
import {
  emitSomaDailySignStatusChanged,
  SOMA_DAILY_SIGN_STATUS_CHANGED_EVENT
} from './soma-daily-sign-events'

type SomaDailySignVariant = 'menu' | 'card' | 'rail'

const AUTO_HIDE_MS = 15_000
const SUCCESS_HIDE_MS = 1_500
const AUTO_PROMPT_KEY_PREFIX = 'soma.dailySignAutoPrompt'

const formatPoints = (value: number, locale: string): string =>
  value.toLocaleString(locale, { maximumFractionDigits: 0 })

const localDateKey = (): string => {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

const autoPromptStorageKey = (accountId?: string): string =>
  `${AUTO_PROMPT_KEY_PREFIX}:${accountId || 'account'}:${localDateKey()}`

const hasSeenAutoPrompt = (accountId?: string): boolean => {
  try {
    return window.localStorage.getItem(autoPromptStorageKey(accountId)) === '1'
  } catch {
    return false
  }
}

const markAutoPromptSeen = (accountId?: string): void => {
  try {
    window.localStorage.setItem(autoPromptStorageKey(accountId), '1')
  } catch {
    // A blocked localStorage must not prevent the user from checking in.
  }
}

export const SomaDailySignButton = ({
  variant = 'menu',
  accountId,
  className,
  onClaimed
}: {
  variant?: SomaDailySignVariant
  accountId?: string
  className?: string
  onClaimed?: (result: SomaCommerceDailySignResult) => void
}): React.JSX.Element | null => {
  const { t, i18n } = useTranslation()
  const showServerMessage = i18n.language.startsWith('zh')
  const [status, setStatus] = useState<SomaCommerceDailySignStatus>()
  const [loading, setLoading] = useState(true)
  const [checked, setChecked] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [visible, setVisible] = useState(false)
  const [message, setMessage] = useState<string>()
  const [failed, setFailed] = useState(false)
  const hideTimerRef = useRef<number | null>(null)
  const requestVersionRef = useRef(0)
  const checkedRef = useRef(false)

  const clearHideTimer = useCallback((): void => {
    if (hideTimerRef.current == null) return
    window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = null
  }, [])

  const hideAfter = useCallback(
    (delay: number): void => {
      clearHideTimer()
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false)
        hideTimerRef.current = null
      }, delay)
    },
    [clearHideTimer]
  )

  const load = useCallback(async (): Promise<void> => {
    const getStatus = window.api?.somaCommerce?.getDailySignStatus
    if (typeof getStatus !== 'function') {
      setLoading(false)
      setChecked(true)
      checkedRef.current = true
      return
    }

    const requestVersion = ++requestVersionRef.current
    setLoading(true)
    try {
      const next = await getStatus()
      if (requestVersion !== requestVersionRef.current) return
      const firstCheck = !checkedRef.current
      setStatus(next)
      setChecked(true)
      checkedRef.current = true
      setFailed(false)
      setMessage(undefined)

      if (variant !== 'rail' || !firstCheck) return
      if (!next.enabled || next.rewardPoints <= 0 || next.signedToday) {
        clearHideTimer()
        setVisible(false)
        return
      }
      if (hasSeenAutoPrompt(accountId)) return

      markAutoPromptSeen(accountId)
      setVisible(true)
      hideAfter(AUTO_HIDE_MS)
    } catch (error) {
      if (requestVersion !== requestVersionRef.current) return
      checkedRef.current = false
      setChecked(false)
      setFailed(true)
      setMessage(somaCommerceOperationsError(error, t, showServerMessage))
      if (variant === 'rail') setVisible(false)
    } finally {
      if (requestVersion === requestVersionRef.current) setLoading(false)
    }
  }, [accountId, clearHideTimer, hideAfter, showServerMessage, t, variant])

  useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(() => {
      if (!cancelled) void load()
    })

    const refresh = (): void => {
      if (!cancelled) void load()
    }
    window.addEventListener(SOMA_ACCOUNT_CHANGED_EVENT, refresh)
    return () => {
      cancelled = true
      requestVersionRef.current += 1
      clearHideTimer()
      window.removeEventListener(SOMA_ACCOUNT_CHANGED_EVENT, refresh)
    }
  }, [clearHideTimer, load])

  useEffect(() => {
    const handleStatusChanged = (event: Event): void => {
      const signed =
        event instanceof CustomEvent &&
        Boolean((event as CustomEvent<{ signed?: boolean }>).detail?.signed)
      checkedRef.current = true
      setChecked(true)
      setStatus((previous) => (previous ? { ...previous, signedToday: signed } : previous))
      if (signed) {
        clearHideTimer()
        if (variant === 'rail') setVisible(false)
      }
    }
    window.addEventListener(SOMA_DAILY_SIGN_STATUS_CHANGED_EVENT, handleStatusChanged)
    return () => {
      window.removeEventListener(SOMA_DAILY_SIGN_STATUS_CHANGED_EVENT, handleStatusChanged)
    }
  }, [clearHideTimer, variant])

  const claim = async (): Promise<void> => {
    const claimDailySign = window.api?.somaCommerce?.claimDailySign
    if (typeof claimDailySign !== 'function' || claiming || status?.signedToday) return
    setClaiming(true)
    setMessage(undefined)
    setFailed(false)
    try {
      const result = await claimDailySign()
      checkedRef.current = true
      setChecked(true)
      setStatus(result.status)
      emitSomaDailySignStatusChanged(true)
      emitSomaAccountBalanceChanged()
      onClaimed?.(result)

      if (variant === 'card') {
        setMessage(
          result.alreadySigned
            ? t('Already checked in today.')
            : t('Checked in. {{points}} points were added.', {
                points: formatPoints(result.pointsGranted, i18n.language)
              })
        )
      }

      if (variant === 'rail') {
        clearHideTimer()
        setVisible(true)
        hideAfter(SUCCESS_HIDE_MS)
      }
    } catch (error) {
      setFailed(true)
      setMessage(somaCommerceOperationsError(error, t, showServerMessage))
      if (variant === 'rail') setVisible(true)
    } finally {
      setClaiming(false)
    }
  }

  const reward = status ? formatPoints(status.rewardPoints, i18n.language) : '0'
  const signedLabel = t('Checked in today')
  const undoneLabel = t('Check in for {{points}} points', { points: reward })
  const configured = Boolean(status?.enabled && status.rewardPoints > 0)

  if (variant === 'rail') {
    if (!checked || !configured || !status || !visible) return null
    const signed = status.signedToday
    return (
      <aside
        aria-live="polite"
        aria-label={t('Daily check-in')}
        data-testid="soma-daily-sign-card"
        className={cn(
          'absolute inset-x-0 bottom-[calc(100%_+_8px)] z-20 overflow-hidden rounded-[14px] border border-border-300/90 bg-gradient-to-br from-primary/[0.09] via-bg-000 to-bg-000 p-3.5 text-text-000 shadow-[0_14px_34px_rgba(35,39,47,0.16)]',
          className
        )}
      >
        <button
          type="button"
          aria-label={t('Dismiss')}
          title={t('Dismiss')}
          onClick={() => {
            clearHideTimer()
            setVisible(false)
          }}
          className="absolute right-2 top-2 grid size-6 place-items-center rounded-md text-text-300 outline-none transition-colors hover:bg-bg-200/80 hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-2.5 pr-7">
          <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-gradient-to-br from-primary to-primary/75 text-primary-foreground shadow-[0_6px_14px_rgba(15,23,42,0.16)]">
            {signed ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <CalendarCheck2 className="size-4" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold leading-5 tracking-[-0.01em] text-text-000">
              {t('Daily check-in')}
            </p>
            {signed ? (
              <p className="mt-0.5 flex items-center gap-1 text-xs leading-4 text-emerald-700 dark:text-emerald-300">
                <Check className="size-3" aria-hidden="true" />
                {signedLabel}
              </p>
            ) : (
              <p className="mt-0.5 text-xs leading-4 text-text-300">{undoneLabel}</p>
            )}
          </div>
        </div>
        {signed ? null : (
          <button
            type="button"
            data-testid="soma-daily-sign-rail"
            title={undoneLabel}
            disabled={claiming}
            onClick={() => void claim()}
            className="mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-75"
          >
            {claiming ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-3.5" aria-hidden="true" />
            )}
            <span>{t('Check in')}</span>
          </button>
        )}
        {message ? (
          <p
            role={failed ? 'alert' : 'status'}
            className={cn(
              'mt-2 text-xs leading-4',
              failed ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-300'
            )}
          >
            {message}
          </p>
        ) : null}
      </aside>
    )
  }

  if (variant === 'card') {
    if (loading || !checked || !configured || !status) return null
    return (
      <div
        data-testid="soma-daily-sign-card"
        className={cn(
          'rounded-[12px] border border-primary/20 bg-gradient-to-br from-primary/[0.07] via-bg-000 to-bg-000 px-4 py-3.5',
          className
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-text-000">
              <CalendarCheck2 className="size-3.5 text-primary" aria-hidden="true" />
              {t('Daily check-in')}
            </p>
            <p className="mt-1 text-xs leading-5 text-text-300">
              {status.signedToday
                ? t('You have checked in today. Total check-ins: {{total}}.', {
                    total: status.totalSignDays
                  })
                : t('Check in today to receive {{points}} points. Total check-ins: {{total}}.', {
                    points: reward,
                    total: status.totalSignDays
                  })}
            </p>
          </div>
          <Button
            size="xs"
            variant={status.signedToday ? 'outline' : 'default'}
            disabled={claiming || status.signedToday}
            onClick={() => void claim()}
          >
            {claiming ? (
              <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
            ) : status.signedToday ? (
              <Check className="size-3" aria-hidden="true" />
            ) : (
              <Sparkles className="size-3" aria-hidden="true" />
            )}
            {status.signedToday ? t('Checked in') : t('Check in')}
          </Button>
        </div>
        {message ? (
          <p
            role={failed ? 'alert' : 'status'}
            className={cn('mt-2 text-xs leading-4', failed ? 'text-destructive' : 'text-primary')}
          >
            {message}
          </p>
        ) : null}
      </div>
    )
  }

  if (checked && !configured) return null
  const signed = Boolean(status?.signedToday)
  const checking = loading || !checked
  return (
    <div data-testid="soma-daily-sign-menu" className={className}>
      <button
        type="button"
        disabled={checking || claiming || signed}
        onClick={() => void claim()}
        className={cn(
          'group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13px] outline-none transition-colors hover:bg-bg-200/70 hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-transparent',
          signed ? 'text-emerald-700 dark:text-emerald-300' : 'text-text-100'
        )}
      >
        <span
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-md',
            signed
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'bg-primary/10 text-primary'
          )}
        >
          {checking || claiming ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : signed ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <CalendarCheck2 className="size-3.5" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{t('Daily check-in')}</span>
        <span
          className={cn(
            'shrink-0 text-xs font-semibold',
            signed ? 'text-emerald-700 dark:text-emerald-300' : 'text-primary'
          )}
        >
          {checking || claiming ? t('Checking…') : signed ? t('Checked in') : t('Check in')}
        </span>
      </button>
      {message ? (
        <p
          role={failed ? 'alert' : 'status'}
          className={cn(
            'mx-2 mt-1 text-xs leading-4',
            failed ? 'text-destructive' : 'text-primary'
          )}
        >
          {message}
        </p>
      ) : null}
    </div>
  )
}

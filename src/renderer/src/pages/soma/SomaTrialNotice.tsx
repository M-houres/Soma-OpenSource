import { AlertTriangle, Gift } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { SomaCommerceBalanceSummary } from '../../../../shared/soma-commerce'

import { formatSomaTrialDate, somaTrialState } from './soma-points'

type SomaTrial = NonNullable<SomaCommerceBalanceSummary['trial']>

type SomaTrialNoticeProps = {
  trial: SomaTrial
  variant: 'rail' | 'menu'
  onClick?: () => void
}

const TrialContent = ({
  trial,
  compact = false
}: {
  trial: SomaTrial
  compact?: boolean
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const remaining = trial.pointsRemaining.toLocaleString(i18n.language)
  const granted = trial.pointsGranted.toLocaleString(i18n.language)
  const date = formatSomaTrialDate(trial.expiresAt, i18n.language)
  const state = somaTrialState(trial)
  const amount =
    state === 'active'
      ? t('{{remaining}} of {{granted}} trial points remaining', { remaining, granted })
      : state === 'used_up'
        ? t('Trial points used up')
        : t('Points expired')
  const timing = state === 'expired' ? date : t('Expires {{date}}', { date })

  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{t('New-user trial')}</span>
        <span
          className={cn(
            'mt-0.5 block text-xs leading-4 text-text-300',
            compact ? 'truncate' : 'break-words'
          )}
        >
          {amount} · {timing}
        </span>
      </span>
    </>
  )
}

export const SomaTrialNotice = ({
  trial,
  variant,
  onClick
}: SomaTrialNoticeProps): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const state = somaTrialState(trial)
  const inactive = state !== 'active'
  const date = formatSomaTrialDate(trial.expiresAt, i18n.language)
  const remaining = trial.pointsRemaining.toLocaleString(i18n.language)
  const granted = trial.pointsGranted.toLocaleString(i18n.language)
  const label =
    state === 'active'
      ? `${t('New-user trial')} · ${t('{{remaining}} of {{granted}} trial points remaining', { remaining, granted })} · ${t('Expires {{date}}', { date })}`
      : state === 'used_up'
        ? `${t('New-user trial')} · ${t('Trial points used up')} · ${t('Expires {{date}}', { date })}`
        : `${t('New-user trial')} · ${t('Expired {{date}}', { date })}`
  const Icon = inactive ? AlertTriangle : Gift
  const className = cn(
    'group flex w-full items-center gap-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
    variant === 'rail'
      ? 'rounded-md border px-2 py-1.5 text-xs'
      : 'rounded-lg border px-2.5 py-2 text-[12px]',
    inactive
      ? 'border-amber-300/80 bg-amber-50/70 text-amber-900 hover:bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/20 dark:text-amber-200 dark:hover:bg-amber-950/30'
      : 'border-border-300/80 bg-bg-000 text-text-200 hover:border-primary/20 hover:bg-primary/[0.035] hover:text-text-000'
  )
  const content = <TrialContent trial={trial} compact={variant === 'rail'} />
  const icon = (
    <Icon
      className={cn(
        'shrink-0',
        inactive ? 'text-amber-600 dark:text-amber-400' : 'text-primary',
        variant === 'rail' ? 'size-3.5' : 'size-4'
      )}
      aria-hidden="true"
    />
  )

  if (!onClick) {
    return (
      <div
        data-testid={variant === 'rail' ? 'soma-trial-reminder' : 'soma-account-trial-reminder'}
        data-state={state}
        className={className}
        aria-label={label}
      >
        {icon}
        {content}
      </div>
    )
  }

  return (
    <button
      type="button"
      data-testid={variant === 'rail' ? 'soma-trial-reminder' : 'soma-account-trial-reminder'}
      data-state={state}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={className}
    >
      {icon}
      {content}
    </button>
  )
}

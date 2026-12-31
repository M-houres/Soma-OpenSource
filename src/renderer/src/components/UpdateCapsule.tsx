/* Hallmark · pre-emit critique: P5 H5 E5 S5 R5 V5 */
/* Hallmark · component: update action · genre: modern-minimal · theme: existing Soma
 * states: default · hover · focus · active · disabled · loading · error · success
 * contrast: existing project token pairs
 */
import { ArrowUp, LoaderCircle, RefreshCw, RotateCcw, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useUpdateStore } from '@/stores/update-store'
import { UPDATE_INSTALLATION_REQUIRED, type UpdateStatus } from '../../../shared/update'

type UpdateCapsuleProps = {
  withTooltipProvider?: boolean
  className?: string
  variant?: 'home' | 'session' | 'icon'
}

const updateCopy = (
  status: UpdateStatus,
  t: (key: string, options?: Record<string, unknown>) => string
): { title: string; action: string; icon: LucideIcon } => {
  if (status.state === 'downloading') {
    return {
      title: t('Downloading'),
      action: `${Math.round(status.progress ?? 0)}%`,
      icon: LoaderCircle
    }
  }
  if (status.state === 'ready') {
    return {
      title: t('Update ready'),
      action: status.applyKind === 'installer' ? t('Install') : t('Restart'),
      icon: RefreshCw
    }
  }
  if (status.error === UPDATE_INSTALLATION_REQUIRED) {
    return { title: t('Installation required'), action: t('Install'), icon: ArrowUp }
  }
  if (status.state === 'error') {
    return { title: t('Update failed'), action: t('Retry'), icon: RotateCcw }
  }
  return { title: t('New version'), action: t('Update', { context: 'verb' }), icon: ArrowUp }
}

const UpdateMark = ({
  Icon,
  status
}: {
  Icon: LucideIcon
  status: UpdateStatus
}): React.JSX.Element => {
  return (
    <span className="update-reminder-mark" aria-hidden="true">
      <Icon
        className={cn(
          'relative z-10 size-3.5',
          status.state === 'downloading' && 'animate-spin motion-reduce:animate-none'
        )}
        strokeWidth={2.25}
      />
    </span>
  )
}

// The capsule is a quiet reminder, not a second primary action: a tinted surface, one small status
// dot, and no looping decoration. Failures keep the same shape instead of turning the whole control
// into a red alarm; the label and tooltip carry the state.
const capsuleTone = (hasError: boolean): string =>
  hasError
    ? 'border-danger-000/30 bg-danger-000/10 text-danger-000 hover:bg-danger-000/15'
    : 'border-primary/25 bg-primary/10 text-primary hover:bg-primary/15'

const UpdateCapsule = ({
  className,
  variant = 'home',
  withTooltipProvider = true
}: UpdateCapsuleProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const status = useUpdateStore((state) => state.status)
  const openDialog = useUpdateStore((state) => state.openDialog)

  const isVisible =
    status.state === 'available' ||
    status.state === 'downloading' ||
    status.state === 'ready' ||
    (status.state === 'error' && Boolean(status.latest))
  if (!isVisible) return null

  const copy = updateCopy(status, t)
  const Icon = copy.icon
  const label = `${copy.title}: ${copy.action}${status.latest ? ` (v${status.latest})` : ''}`
  const hasError = status.state === 'error'
  const hint = status.state === 'available' || status.state === 'ready'

  if (variant === 'session') {
    return (
      <button
        type="button"
        data-variant="session"
        data-state={status.state}
        data-flat="true"
        onClick={() => openDialog()}
        aria-label={label}
        className={cn(
          'update-reminder relative isolate inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-semibold whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:h-11 motion-reduce:transition-none',
          capsuleTone(hasError),
          className
        )}
      >
        <UpdateMark Icon={Icon} status={status} />
        <span className="relative z-10">{copy.action}</span>
        {hint ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      </button>
    )
  }

  const details = (
    <TooltipContent
      data-update-details
      side="bottom"
      align="end"
      sideOffset={6}
      className={cn(
        'flex w-44 flex-col gap-0.5 border border-border bg-popover px-2.5 py-2 text-left text-popover-foreground shadow-menu',
        hasError && 'border-danger-000/30'
      )}
    >
      <span
        className={cn(
          'text-xs font-medium leading-4 text-muted-foreground',
          hasError && 'text-danger-000'
        )}
      >
        {copy.title}
      </span>
      {status.latest && status.latest !== status.current ? (
        <span className="text-xs leading-4 text-muted-foreground tabular-nums">
          v{status.current} → v{status.latest}
        </span>
      ) : null}
      <span className="text-xs font-semibold leading-4">{copy.action}</span>
    </TooltipContent>
  )

  if (variant === 'icon') {
    const iconButton = (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-variant="icon"
            data-state={status.state}
            data-flat="true"
            onClick={() => openDialog()}
            aria-label={label}
            className={cn(
              'update-reminder relative isolate inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:size-11 motion-reduce:transition-none',
              capsuleTone(hasError),
              className
            )}
          >
            <UpdateMark Icon={Icon} status={status} />
            {hint ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
          </button>
        </TooltipTrigger>
        {details}
      </Tooltip>
    )
    return withTooltipProvider ? <TooltipProvider>{iconButton}</TooltipProvider> : iconButton
  }

  const tooltip = (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-variant="home"
          data-state={status.state}
          data-flat="true"
          onClick={() => openDialog()}
          aria-label={label}
          className={cn(
            'update-reminder relative isolate inline-flex h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center gap-0 rounded-md border px-2 text-xs font-semibold whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11 motion-reduce:transition-none',
            capsuleTone(hasError),
            className
          )}
        >
          <UpdateMark Icon={Icon} status={status} />
          <span className="update-action-label relative z-10" aria-hidden="true">
            <span>
              <span className="block ps-1.5 tabular-nums">{copy.action}</span>
            </span>
          </span>
          {hint ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
        </button>
      </TooltipTrigger>
      {details}
    </Tooltip>
  )
  return withTooltipProvider ? <TooltipProvider>{tooltip}</TooltipProvider> : tooltip
}

export { UpdateCapsule }

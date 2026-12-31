import { useTranslation } from 'react-i18next'

import { formatDuration } from '@/components/remote-job-badge-utils'
import { cn } from '@/lib/utils'

type BackgroundTasksChipSummary = {
  activeCount: number
  needsAttentionCount: number
  oldestActiveStartedAt: number | undefined
  totalTasks: number
}

type BackgroundTasksChipProps = {
  summary: BackgroundTasksChipSummary
  now: number
  expanded: boolean
  onToggle: () => void
}

// Strip capsule that toggles the "Background tasks" ledger below the composer. Counts cover local
// background Runs, remote Compute Jobs, and unmatched delivery records together.
const BackgroundTasksChip = ({
  summary,
  now,
  expanded,
  onToggle
}: BackgroundTasksChipProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  if (summary.activeCount === 0 && summary.totalTasks === 0) return null

  const isActive = summary.activeCount > 0
  const needsAttention = !isActive && summary.needsAttentionCount > 0
  const attentionLabel = t('{{count}} results need attention', {
    defaultValue_one: '{{count}} result needs attention',
    count: summary.needsAttentionCount
  })
  const elapsedMs =
    summary.oldestActiveStartedAt !== undefined
      ? Math.max(0, now - summary.oldestActiveStartedAt)
      : 0

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      aria-label={
        isActive
          ? t('{{count}} running background tasks', {
              defaultValue_one: '{{count}} running background task',
              count: summary.activeCount
            })
          : needsAttention
            ? attentionLabel
            : t('{{count}} background tasks', {
                defaultValue_one: '{{count}} background task',
                count: summary.totalTasks
              })
      }
      title={t(
        'Local Runs and remote Compute Jobs for this Session. Click to show or hide the ledger.'
      )}
      className={cn(
        'flex h-7 cursor-pointer items-center gap-1 rounded-xl px-2.5 text-xs transition-colors duration-200 ease-out',
        isActive
          ? 'text-[var(--session-waiting)]'
          : needsAttention
            ? 'border border-status-warning-foreground/25 bg-status-warning-surface/55 text-status-warning-foreground dark:bg-status-warning-dark-surface/55 dark:text-status-warning-dark-foreground'
            : 'text-text-100'
      )}
      style={
        isActive
          ? {
              background: 'color-mix(in srgb, var(--session-waiting) 10%, transparent)',
              border: '1px solid color-mix(in srgb, var(--session-waiting) 25%, transparent)'
            }
          : needsAttention
            ? undefined
            : {
                background: 'var(--bg-200)',
                border: '1px solid var(--border-200)'
              }
      }
      data-active={isActive || undefined}
      data-needs-attention={needsAttention || undefined}
      data-testid="background-tasks-chip"
    >
      <span aria-hidden="true">{isActive ? '⚡' : '☰'}</span>
      <span>
        {isActive
          ? t('{{count}} running · {{elapsed}}', {
              count: summary.activeCount,
              elapsed: formatDuration(elapsedMs)
            })
          : needsAttention
            ? attentionLabel
            : t('{{count}} tasks', {
                defaultValue_one: '{{count}} task',
                count: summary.totalTasks
              })}
      </span>
      <span
        aria-hidden="true"
        className={cn('text-xs transition-transform duration-150', expanded && 'rotate-180')}
      >
        ▾
      </span>
    </button>
  )
}

export { BackgroundTasksChip }
export type { BackgroundTasksChipSummary }

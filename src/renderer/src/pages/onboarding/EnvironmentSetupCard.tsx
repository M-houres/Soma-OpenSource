import { useTranslation } from 'react-i18next'

import type { EnvironmentCheckId, EnvironmentCheckResult } from '../../../../shared/settings'
import type { EnvironmentCheckProgressState } from '@/stores/settings-store'
import { EnvironmentCheckRow, PendingCheckRow } from '@/components/environment-check-row'
import { ErrorNotice } from '@/components/error-notice'
import { localizeHostEnvironmentCheck } from './environment-check-presentation'

type EnvironmentSetupCardProps = {
  environment: EnvironmentCheckResult | undefined
  error?: string
  progress?: EnvironmentCheckProgressState
}

type HostEnvironmentCheckId = Extract<
  EnvironmentCheckId,
  'system' | 'storage' | 'secure-storage' | 'install-network'
>

// Only the placeholder rows shown before the first result need local labels; once the check returns,
// every row renders the main process's own label for that item. A runtime id can't be interpolated
// into a natural-language key, so each id carries its English text here for `t()` to resolve.
const CHECK_LABELS: Array<{ id: HostEnvironmentCheckId; label: string }> = [
  { id: 'system', label: 'System compatibility' },
  { id: 'storage', label: 'App storage permission' },
  { id: 'secure-storage', label: 'Secure credential storage' },
  { id: 'install-network', label: 'Installation network' }
]

const HOST_CHECK_IDS: readonly HostEnvironmentCheckId[] = CHECK_LABELS.map((check) => check.id)

// Host-only requirement list for the first onboarding step. Agent installation is silent and notebook
// runtime management lives in its dedicated step; neither may leak back into this surface.
const EnvironmentSetupCard = ({
  environment,
  error,
  progress
}: EnvironmentSetupCardProps): React.JSX.Element => {
  const { t } = useTranslation()
  const visibleChecks = environment?.checks.filter((check) =>
    HOST_CHECK_IDS.includes(check.id as HostEnvironmentCheckId)
  )
  const hostNeedsAction = visibleChecks?.some((check) => check.status === 'failed') ?? false
  const activeStage = progress?.startedStages.find(
    (stage) => !progress.completedStages.includes(stage)
  )
  const progressLabel = !progress
    ? undefined
    : activeStage === 'detecting-agent-runtimes'
      ? t('Finishing setup…')
      : activeStage === 'finalizing'
        ? t('Finishing setup…')
        : t('Checking…')

  return (
    <div className="space-y-4">
      {progressLabel ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
          <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-hidden="true" />
          {progressLabel}
        </p>
      ) : null}
      <ul
        className="divide-y divide-border-200"
        aria-label={t('Environment requirements')}
        aria-live="polite"
      >
        {progress
          ? CHECK_LABELS.map((check) => {
              const started = progress.startedStages.includes(check.id)
              const completed = progress.completedStages.includes(check.id)
              return (
                <PendingCheckRow
                  key={check.id}
                  id={check.id}
                  label={t(check.label)}
                  state={completed ? 'completed' : started ? 'checking' : 'waiting'}
                />
              )
            })
          : environment
            ? visibleChecks?.map((check) => (
                <EnvironmentCheckRow
                  key={check.id}
                  check={localizeHostEnvironmentCheck(check, t)}
                />
              ))
            : CHECK_LABELS.map((check) => (
                <PendingCheckRow key={check.id} id={check.id} label={t(check.label)} />
              ))}
      </ul>

      {hostNeedsAction ? (
        <div className="rounded-lg bg-bg-10 px-4 py-4 ring-1 ring-border-200">
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('Resolve the items marked Action needed, then choose Check again.')}
          </p>
        </div>
      ) : null}

      {error ? (
        <ErrorNotice
          role="alert"
          tone="amber"
          title={t('Setup could not be completed')}
          description={error}
        />
      ) : null}
    </div>
  )
}

export { EnvironmentSetupCard }

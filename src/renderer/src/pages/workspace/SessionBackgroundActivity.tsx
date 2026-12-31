import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isComputeJobCancelled } from '@aipoch/compute'
import { Circle, CircleCheck, CircleX, Clock3, Loader2 } from 'lucide-react'

import type { BackgroundResultActivityItem } from '../../../../shared/background-result-delivery'
import type { JobSummary } from '../../../../shared/compute'
import type { NotebookRunRecord, NotebookSessionReference } from '../../../../shared/notebook'
import { ErrorNotice } from '@/components/error-notice'
import { Button } from '@/components/ui/button'
import { backgroundActivityStatusLabel } from './background-activity-presentation'
import { isJobActive, isRunActive } from './use-session-background-tasks'

type Props = {
  sessionId: string
  projectId: string
  /** Undefined until the session's Notebook exists; the Compute Jobs section renders without one. */
  notebook?: NotebookSessionReference
  runs: NotebookRunRecord[]
  jobs: JobSummary[]
  deliveries: BackgroundResultActivityItem[]
  now: number
  onOpenNotebook: (notebook: NotebookSessionReference, runId?: string) => void
  onOpenComputeJob?: (job: JobSummary) => void
  onOpenJobList?: (sessionId: string) => void
}

const terminalStatuses = new Set<NotebookRunRecord['status']>([
  'completed',
  'failed',
  'timeout',
  'interrupted',
  'cancelled'
])

const elapsed = (run: NotebookRunRecord, now: number): string => {
  // A queued Run has not started yet. Its startedAt is the admission time used by older records;
  // admittedAt makes that distinction explicit for new records. Once running, startedAt is the
  // actual dispatch time, so elapsed no longer includes queue wait.
  const startedAt = run.status === 'queued' ? (run.admittedAt ?? run.startedAt) : run.startedAt
  const seconds = Math.max(0, Math.floor(((run.endedAt ?? now) - startedAt) / 1_000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`
}

const taskName = (run: NotebookRunRecord): string =>
  run.script
    .split(/\r?\n/u)
    .find((line) => line.trim())
    ?.trim()
    .slice(0, 80) || run.runId

const shellLaneLabel = (
  run: NotebookRunRecord,
  t: (key: string, values?: Record<string, number>) => string
): string | undefined => {
  if (run.kernelKind !== 'bash') return undefined
  const concurrency = run.shellConcurrency
  return concurrency?.slot
    ? t('Shell slot {{slot}} of {{limit}}', {
        slot: concurrency.slot,
        limit: concurrency.limit
      })
    : t('Waiting for shell slot')
}

// Expanded "Background tasks" ledger above the composer. Fed by
// useSessionBackgroundTasks and toggled by the BackgroundTasksChip in the
// strip; data fetching and ordering live in the hook, this component only
// renders sections and owns optimistic cancelling state.
const SessionBackgroundActivityLedger = ({
  sessionId,
  projectId,
  notebook,
  runs,
  jobs,
  deliveries,
  now,
  onOpenNotebook,
  onOpenComputeJob,
  onOpenJobList
}: Props): React.JSX.Element | null => {
  const { t } = useTranslation()
  const [cancellationRequests, setCancellationRequests] = useState<Set<string>>(() => new Set())
  const [cancellationErrors, setCancellationErrors] = useState<Map<string, string>>(() => new Map())
  const [retryingDeliveries, setRetryingDeliveries] = useState(false)
  const [deliveryRetryError, setDeliveryRetryError] = useState<string>()
  const deliveryBySource = useMemo(
    () =>
      new Map(
        deliveries.map((delivery) => [`${delivery.sourceKind}:${delivery.sourceId}`, delivery])
      ),
    [deliveries]
  )
  const needsAttentionDeliveries = useMemo(
    () => deliveries.filter((delivery) => delivery.needsAttention),
    [deliveries]
  )
  const unmatchedDeliveries = useMemo(
    () =>
      deliveries.filter((delivery) =>
        delivery.sourceKind === 'compute-job'
          ? !jobs.some((job) => job.job_id === delivery.sourceId)
          : !runs.some((run) => run.runId === delivery.sourceId)
      ),
    [deliveries, jobs, runs]
  )
  const cancelling = useMemo(() => {
    const activeIds = new Set<string>([
      ...runs.filter(isRunActive).map(({ runId }) => runId),
      ...jobs.filter(isJobActive).map(({ job_id: jobId }) => jobId)
    ])
    return new Set([
      ...[...cancellationRequests].filter((id) => activeIds.has(id)),
      ...runs
        .filter((run) => isRunActive(run) && run.cancellationRequestedAt !== undefined)
        .map((run) => run.runId)
    ])
  }, [cancellationRequests, jobs, runs])
  if (runs.length === 0 && jobs.length === 0 && deliveries.length === 0) return null

  const retryDeliveries = (): void => {
    if (retryingDeliveries) return
    setRetryingDeliveries(true)
    setDeliveryRetryError(undefined)
    void window.api.backgroundResultDelivery
      .retrySession({ sessionId })
      .catch((error: unknown) => {
        setDeliveryRetryError(error instanceof Error ? error.message : String(error))
      })
      .finally(() => setRetryingDeliveries(false))
  }
  const deliveryStatus = (
    delivery: BackgroundResultActivityItem | undefined
  ): string | undefined => {
    if (!delivery) return undefined
    return delivery.needsAttention ? t('Result delivery needs attention') : t('Delivering result')
  }

  const columnClass =
    'grid min-w-[680px] grid-cols-[minmax(180px,1.4fr)_110px_110px_90px_140px] items-center gap-2'

  const runStatus = (run: NotebookRunRecord): string => {
    const status = cancelling.has(run.runId) ? 'cancelling' : run.status
    if (status === 'queued' && run.queuePosition !== undefined)
      return t('Queued #{{position}}', { position: run.queuePosition })
    return backgroundActivityStatusLabel(status, undefined, t)
  }

  const jobStatus = (job: JobSummary): string => {
    const isCancelling =
      job.cancellation_status === 'cancelling' ||
      (cancelling.has(job.job_id) && job.cancellation_status !== 'failed')
    const effectiveStatus = isCancelling
      ? 'cancelling'
      : isComputeJobCancelled(job)
        ? 'cancelled'
        : job.status
    return backgroundActivityStatusLabel(effectiveStatus, undefined, t)
  }

  const runRow = (run: NotebookRunRecord, ref: NotebookSessionReference): React.JSX.Element => {
    const isActive = isRunActive(run)
    const isCancelling = cancelling.has(run.runId)
    const resultDeliveryStatus = deliveryStatus(deliveryBySource.get(`local-run:${run.runId}`))
    const StatusIcon = isCancelling
      ? Loader2
      : run.status === 'completed'
        ? CircleCheck
        : terminalStatuses.has(run.status)
          ? CircleX
          : run.status === 'queued'
            ? Clock3
            : Circle
    return (
      <div
        key={run.runId}
        className={`${columnClass} min-h-10 border-t border-border-200 px-3 py-1.5 text-xs`}
      >
        <span className="min-w-0 truncate font-medium" title={taskName(run)}>
          {taskName(run)}
        </span>
        <span className="truncate text-text-100">
          {run.kernelKind === 'repl'
            ? t('Persistent REPL')
            : (shellLaneLabel(run, t) ??
              run.environment ??
              (run.kernelKind === 'r' ? 'R' : 'Python'))}
        </span>
        <span className="flex min-w-0 flex-col text-text-100" aria-live="polite">
          <span className="flex items-center gap-1.5">
            <StatusIcon
              className={
                isCancelling ? 'size-3.5 animate-spin motion-reduce:animate-none' : 'size-3.5'
              }
              aria-hidden="true"
            />
            {runStatus(run)}
          </span>
          {resultDeliveryStatus ? (
            <span className="truncate text-xs text-text-300">{resultDeliveryStatus}</span>
          ) : null}
        </span>
        <span className="tabular-nums text-text-100">{elapsed(run, now)}</span>
        <span className="flex justify-end gap-1">
          <Button variant="outline" size="xs" onClick={() => onOpenNotebook(ref, run.runId)}>
            {t('Open')}
          </Button>
          {isActive ? (
            <Button
              variant="destructive"
              size="xs"
              disabled={isCancelling}
              onClick={() => {
                setCancellationErrors((current) => {
                  const next = new Map(current)
                  next.delete(run.runId)
                  return next
                })
                setCancellationRequests((current) => new Set(current).add(run.runId))
                void window.api.notebook
                  .cancelBackgroundRun({
                    ...ref,
                    runId: run.runId,
                    agentFrameId: run.agentFrameId
                  })
                  .catch((error: unknown) => {
                    setCancellationErrors((current) =>
                      new Map(current).set(
                        run.runId,
                        error instanceof Error ? error.message : String(error)
                      )
                    )
                    setCancellationRequests((current) => {
                      const next = new Set(current)
                      next.delete(run.runId)
                      return next
                    })
                  })
              }}
            >
              {t('Cancel')}
            </Button>
          ) : null}
        </span>
        {isActive && cancellationErrors.has(run.runId) ? (
          <ErrorNotice
            inline
            className="col-span-full"
            role="alert"
            tone="amber"
            title={t('Cancellation request failed')}
            description={cancellationErrors.get(run.runId)}
          />
        ) : null}
      </div>
    )
  }

  const jobRow = (job: JobSummary): React.JSX.Element => {
    const isActive = isJobActive(job)
    const isCancelling =
      job.cancellation_status === 'cancelling' ||
      (cancelling.has(job.job_id) && job.cancellation_status !== 'failed')
    const resultDeliveryStatus = deliveryStatus(deliveryBySource.get(`compute-job:${job.job_id}`))
    const StatusIcon = isCancelling
      ? Loader2
      : job.status === 'success'
        ? CircleCheck
        : isActive
          ? job.status === 'running'
            ? Circle
            : Clock3
          : CircleX
    const startedAt = job.started_at ?? job.created_at
    const endedAt = job.finished_at ?? (isActive ? now : startedAt)
    const seconds = Math.max(0, Math.floor((endedAt - startedAt) / 1_000))
    const duration = `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
    return (
      <div
        key={`compute:${job.job_id}`}
        className={`${columnClass} min-h-10 border-t border-border-200 px-3 py-1.5 text-xs`}
      >
        <span className="min-w-0 truncate font-medium" title={job.intent}>
          {job.intent}
        </span>
        <span className="truncate text-text-100">
          {t('Remote · {{host}}', { host: job.display_name })}
        </span>
        <span className="flex min-w-0 flex-col text-text-100" aria-live="polite">
          <span className="flex items-center gap-1.5">
            <StatusIcon
              className={
                isCancelling ? 'size-3.5 animate-spin motion-reduce:animate-none' : 'size-3.5'
              }
              aria-hidden="true"
            />
            {jobStatus(job)}
          </span>
          {resultDeliveryStatus ? (
            <span className="truncate text-xs text-text-300">{resultDeliveryStatus}</span>
          ) : null}
        </span>
        <span className="tabular-nums text-text-100">{duration}</span>
        <span className="flex justify-end gap-1">
          <Button variant="outline" size="xs" onClick={() => onOpenComputeJob?.(job)}>
            {t('Open')}
          </Button>
          {isActive ? (
            <Button
              variant="destructive"
              size="xs"
              disabled={isCancelling}
              onClick={() => {
                setCancellationErrors((current) => {
                  const next = new Map(current)
                  next.delete(job.job_id)
                  return next
                })
                setCancellationRequests((current) => new Set(current).add(job.job_id))
                void window.api.compute
                  .jobsCancel({
                    jobId: job.job_id,
                    providerId: job.provider_id,
                    sessionId,
                    projectId
                  })
                  .catch((error: unknown) => {
                    setCancellationErrors((current) =>
                      new Map(current).set(
                        job.job_id,
                        error instanceof Error ? error.message : String(error)
                      )
                    )
                    setCancellationRequests((current) => {
                      const next = new Set(current)
                      next.delete(job.job_id)
                      return next
                    })
                  })
              }}
            >
              {t('Cancel')}
            </Button>
          ) : null}
        </span>
        {isActive &&
        (cancellationErrors.has(job.job_id) || job.cancellation_status === 'failed') ? (
          <ErrorNotice
            inline
            className="col-span-full"
            role="alert"
            tone="amber"
            title={
              job.cancellation_status === 'failed'
                ? t('Cancellation failed')
                : t('Cancellation request failed')
            }
            description={cancellationErrors.get(job.job_id) ?? job.cancellation_error?.message}
          />
        ) : null}
      </div>
    )
  }

  const deliveryRow = (delivery: BackgroundResultActivityItem): React.JSX.Element => {
    const StatusIcon = delivery.needsAttention ? CircleX : Circle
    const label =
      deliveryStatus(delivery) ??
      backgroundActivityStatusLabel(delivery.status, delivery.outcomeStatus, t)
    return (
      <div
        key={`delivery:${delivery.id}`}
        className={`${columnClass} min-h-10 border-t border-border-200 px-3 py-1.5 text-xs`}
      >
        <span className="min-w-0 truncate font-medium" title={delivery.title ?? delivery.sourceId}>
          {delivery.title ?? delivery.sourceId}
        </span>
        <span className="truncate text-text-100">
          {delivery.lane ?? delivery.executionType ?? t('Background')}
        </span>
        <span className="flex items-center gap-1.5 text-text-100" aria-live="polite">
          <StatusIcon className="size-3.5" aria-hidden="true" />
          {label}
        </span>
        <span className="text-text-300">—</span>
        <span className="flex justify-end">
          {delivery.needsAttention ? (
            <Button
              variant="outline"
              size="xs"
              disabled={retryingDeliveries}
              onClick={retryDeliveries}
            >
              {t('Retry delivery')}
            </Button>
          ) : null}
        </span>
      </div>
    )
  }

  const sectionHeader = (label: string, count: number): React.JSX.Element => (
    <div className="min-w-[680px] border-t border-border-200 bg-bg-100 px-3 py-1 text-xs font-semibold tracking-wide text-text-300 uppercase">
      {label} · {count}
    </div>
  )

  return (
    <section
      className="relative z-10 mb-2 max-h-[min(40dvh,24rem)] overflow-auto overscroll-contain rounded-xl border border-border-200 bg-bg-000 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      aria-label={t('Background tasks')}
      tabIndex={0}
      data-testid="session-background-activity"
    >
      {needsAttentionDeliveries.length > 0 ? (
        <ErrorNotice
          inline
          tone="amber"
          title={t('Result delivery needs attention')}
          description={t(
            'Soma exhausted the automatic retry budget for {{count}} background results. Retry delivery or inspect the source Run.',
            { count: needsAttentionDeliveries.length }
          )}
          primaryButton={{
            label: t('Retry delivery'),
            onClick: retryDeliveries,
            loading: retryingDeliveries
          }}
        />
      ) : null}
      {deliveryRetryError ? (
        <ErrorNotice
          inline
          role="alert"
          level="error"
          title={t('Delivery retry failed')}
          description={deliveryRetryError}
        />
      ) : null}
      <div
        className={`${columnClass} sticky top-0 z-20 bg-bg-200 px-3 py-1.5 text-xs font-semibold tracking-wide text-text-300 uppercase`}
      >
        <span>{t('Task')}</span>
        <span>{t('Lane')}</span>
        <span>{t('Status')}</span>
        <span>{t('Elapsed')}</span>
        <span className="text-right">{t('Manage in Session')}</span>
      </div>
      {notebook && runs.length > 0 ? (
        <>
          {sectionHeader(t('Local runs'), runs.length)}
          {runs.map((item) => runRow(item, notebook))}
        </>
      ) : null}
      {jobs.length > 0 ? (
        <>
          <div className="flex min-w-[680px] items-center justify-between border-t border-border-200 bg-bg-100 px-3 py-1 text-xs font-semibold tracking-wide text-text-300 uppercase">
            <span>
              {t('Compute jobs')} · {jobs.length}
            </span>
            {onOpenJobList ? (
              <Button
                variant="ghost"
                size="xs"
                className="normal-case tracking-normal"
                onClick={() => onOpenJobList(sessionId)}
              >
                {t('View all jobs')}
              </Button>
            ) : null}
          </div>
          {jobs.map(jobRow)}
        </>
      ) : null}
      {unmatchedDeliveries.length > 0 ? (
        <>
          {sectionHeader(t('Result deliveries'), unmatchedDeliveries.length)}
          {unmatchedDeliveries.map(deliveryRow)}
        </>
      ) : null}
    </section>
  )
}

const SessionBackgroundActivity = (props: Props): React.JSX.Element => (
  <SessionBackgroundActivityLedger
    key={JSON.stringify([props.projectId, props.sessionId])}
    {...props}
  />
)

export { SessionBackgroundActivity }

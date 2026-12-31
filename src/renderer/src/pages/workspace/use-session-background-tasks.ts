import { useEffect, useMemo, useState } from 'react'
import { isComputeJobCancelled } from '@aipoch/compute'

import { sessionExportLocked, usePackageOperationStore } from '../../stores/package-operation-store'
import {
  desktopRuntimeWritable,
  getDesktopRuntimeEpoch,
  useDesktopRuntimeRecoveryStore
} from '../../stores/desktop-runtime-recovery-store'
import type { BackgroundResultActivityItem } from '../../../../shared/background-result-delivery'
import type { JobSummary } from '../../../../shared/compute'
import type { NotebookRunRecord, NotebookSessionReference } from '../../../../shared/notebook'

// Shared data source for the composer-area background-task surfaces: the strip
// summary chip and the expandable "Background tasks" ledger. Local background
// Runs need the session's Notebook; all Compute Jobs stay observable without
// one or an awaiting delivery, so the hook must be callable before the
// Notebook reference exists.
type SessionBackgroundTasks = {
  /** Background Runs, active first, with recently completed activity kept. */
  runs: NotebookRunRecord[]
  /** All Compute Jobs, active first. */
  jobs: JobSummary[]
  /** Results waiting for the agent, including exhausted deliveries that need user action. */
  deliveries: BackgroundResultActivityItem[]
  /** Ticks every second while anything is live; frozen otherwise. */
  now: number
  /** Counts for the collapsed strip chip, including exhausted result deliveries. */
  summary: {
    activeCount: number
    needsAttentionCount: number
    oldestActiveStartedAt: number | undefined
    totalTasks: number
  }
}

const isRunActive = (run: NotebookRunRecord): boolean =>
  run.status === 'queued' || run.status === 'running'

const isJobActive = (job: JobSummary): boolean =>
  !isComputeJobCancelled(job) &&
  (job.status === 'queued' || job.status === 'submitted' || job.status === 'running')

const jobStartedAt = (job: JobSummary): number => job.started_at ?? job.created_at

type TaskSnapshot = Readonly<{
  identityKey?: string
  runs: NotebookRunRecord[]
  deliveries: BackgroundResultActivityItem[]
  computeJobs: JobSummary[]
}>

const EMPTY_TASK_SNAPSHOT: TaskSnapshot = { runs: [], deliveries: [], computeJobs: [] }

const useSessionBackgroundTasks = (
  sessionId: string | undefined,
  projectId: string | undefined,
  notebook: NotebookSessionReference | undefined
): SessionBackgroundTasks => {
  const exportLocked = usePackageOperationStore((state) =>
    sessionExportLocked(
      state.operation,
      sessionId && projectId ? { id: sessionId, projectId } : undefined
    )
  )
  const identityKey = sessionId && projectId ? `${projectId}\0${sessionId}` : undefined
  const recoveryPhase = useDesktopRuntimeRecoveryStore((state) => state.phase)
  const recoveryEpoch = useDesktopRuntimeRecoveryStore((state) => state.epoch)
  const [snapshot, setSnapshot] = useState<TaskSnapshot>(EMPTY_TASK_SNAPSHOT)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!sessionId || !projectId || !identityKey) return
    // No transport means every read fails and the old 30s poll turned a disconnected desktop
    // into a permanent stream of failed IPC calls. Keep the last-known snapshot on screen and
    // let the phase change re-run this effect once the runtime is usable again.
    if (recoveryPhase !== 'connected') return
    let active = true
    let requestVersion = 0
    let loading = false
    let pending = false
    const load = async (): Promise<void> => {
      if (!active || !desktopRuntimeWritable()) return
      const version = ++requestVersion
      // Coalesce event bursts and repair polls without overlapping snapshot reads. Invalidate the
      // current read immediately; one trailing read observes everything received while it ran.
      if (loading) {
        pending = true
        return
      }
      loading = true
      try {
        const epoch = getDesktopRuntimeEpoch()
        const [state, activity, jobs] = await Promise.all([
          // Notebook state can initialize runtime resources, so respect the export admission lock.
          notebook && !exportLocked
            ? window.api.notebook.state(notebook).catch(() => undefined)
            : Promise.resolve(undefined),
          window.api.backgroundResultDelivery?.getSessionActivity
            ? window.api.backgroundResultDelivery
                .getSessionActivity({ sessionId })
                .catch(() => undefined)
            : Promise.resolve(undefined),
          window.api.compute?.jobsList({ sessionId }).catch(() => undefined)
        ])
        // Drop reads that started before a reconnect: they describe the previous runtime.
        if (!active || version !== requestVersion || getDesktopRuntimeEpoch() !== epoch) return
        setSnapshot((current) => {
          const previous = current.identityKey === identityKey ? current : EMPTY_TASK_SNAPSHOT
          return {
            identityKey,
            runs: state
              ? state.runs.filter((run) => run.executionMode === 'background')
              : previous.runs,
            deliveries: activity ? [...activity.awaitingAgent] : previous.deliveries,
            computeJobs: jobs ?? previous.computeJobs
          }
        })
      } finally {
        loading = false
        if (active && pending) {
          pending = false
          void load()
        }
      }
    }
    const stopDelivery =
      window.api.backgroundResultDelivery?.onChanged?.((event) => {
        if (event.projectId === projectId) void load()
      }) ?? (() => undefined)
    const stop =
      window.api.notebook?.onChanged((event) => {
        if (event.sessionId === sessionId && event.projectId === projectId) {
          void load()
        }
      }) ?? (() => undefined)
    const stopCompute = window.api.compute?.onJobUpdated((job) => {
      if (job.session_id === sessionId && job.project_id === projectId) {
        void load()
      }
    })
    void load()
    const poll = window.setInterval(() => void load(), 30_000)
    return () => {
      active = false
      stopDelivery()
      stop()
      stopCompute?.()
      window.clearInterval(poll)
    }
  }, [exportLocked, identityKey, notebook, projectId, recoveryEpoch, recoveryPhase, sessionId])

  const current = snapshot.identityKey === identityKey ? snapshot : EMPTY_TASK_SNAPSHOT
  const { runs, deliveries, computeJobs } = current

  const deliveryByRunId = useMemo(
    () =>
      new Map(
        deliveries.flatMap((delivery) =>
          delivery.sourceKind === 'local-run' ? [[delivery.sourceId, delivery] as const] : []
        )
      ),
    [deliveries]
  )
  const orderedRuns = useMemo(
    () =>
      [...runs]
        .filter((run) => isRunActive(run) || deliveryByRunId.has(run.runId))
        .sort((left, right) => {
          const leftActive = isRunActive(left)
          const rightActive = isRunActive(right)
          return leftActive === rightActive ? right.startedAt - left.startedAt : leftActive ? -1 : 1
        }),
    [deliveryByRunId, runs]
  )
  const orderedJobs = useMemo(
    () =>
      [...computeJobs].sort((left, right) => {
        const leftActive = isJobActive(left)
        const rightActive = isJobActive(right)
        return leftActive === rightActive ? right.created_at - left.created_at : leftActive ? -1 : 1
      }),
    [computeJobs]
  )
  const unmatchedDeliveries = useMemo(
    () =>
      deliveries
        .filter((delivery) =>
          delivery.sourceKind === 'compute-job'
            ? !computeJobs.some((job) => job.job_id === delivery.sourceId)
            : !runs.some((run) => run.runId === delivery.sourceId)
        )
        .sort(
          (left, right) =>
            Number(right.needsAttention) - Number(left.needsAttention) ||
            right.updatedAt - left.updatedAt
        ),
    [computeJobs, deliveries, runs]
  )

  const hasLiveRun = useMemo(
    () => orderedRuns.some(isRunActive) || orderedJobs.some(isJobActive),
    [orderedJobs, orderedRuns]
  )
  useEffect(() => {
    if (!hasLiveRun) return
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [hasLiveRun])

  const summary = useMemo(() => {
    const activeRuns = orderedRuns.filter(isRunActive)
    const activeJobs = orderedJobs.filter(isJobActive)
    const startedAts = [...activeRuns.map((run) => run.startedAt), ...activeJobs.map(jobStartedAt)]
    return {
      activeCount: activeRuns.length + activeJobs.length,
      needsAttentionCount: deliveries.filter((delivery) => delivery.needsAttention).length,
      oldestActiveStartedAt: startedAts.length > 0 ? Math.min(...startedAts) : undefined,
      totalTasks: orderedRuns.length + orderedJobs.length + unmatchedDeliveries.length
    }
  }, [deliveries, orderedJobs, orderedRuns, unmatchedDeliveries.length])

  return {
    runs: orderedRuns,
    jobs: orderedJobs,
    deliveries,
    now,
    summary
  }
}

export { isJobActive, isRunActive, useSessionBackgroundTasks }
export type { SessionBackgroundTasks }

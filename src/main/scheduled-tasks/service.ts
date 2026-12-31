import { randomUUID } from 'node:crypto'

import { createLogger, diagnosticErrorFields } from '@aipoch/diagnostics/node'

import type {
  CreateScheduledTaskRequest,
  DeleteScheduledTaskRequest,
  ScheduledTask,
  ScheduledTaskAction,
  ScheduledTaskBlockedReason,
  ScheduledTaskNotebookLanguage,
  ScheduledTaskNotebookReference,
  ScheduledTaskNotebookReferenceRequest,
  ScheduledTaskNotebookScript,
  ScheduledTaskArtifactReference,
  ScheduledTaskLogEvidence,
  ScheduledTaskOutputFile,
  ScheduledTaskPermissionMode,
  ScheduledTaskActionRequest,
  ScheduledTaskRunRecord,
  ScheduledTaskSnapshot,
  UpdateScheduledTaskRequest
} from '../../shared/scheduled-tasks'
import {
  scheduledTaskSchema,
  SCHEDULED_TASK_NOTEBOOK_SESSION_PREFIX
} from '../../shared/scheduled-tasks'
import type { StartTaskRunRequest, TaskRun } from '../../shared/task-api'
import { resolveSystemTimeZone } from '../../shared/schedule-time'
import type { SessionGoalContext } from '../../shared/session-goal'
import { toErrorMessage } from '../error-message'
import { nextScheduledRunAt } from './schedule'

const TICK_INTERVAL_MS = 30_000
const APP_CLOSED_MESSAGE = 'Soma closed before this run finished.'
// A normal tick starts a due task within one 30 s tick interval. A slot this far behind means the
// scheduler was not running, so the run is surfaced as a catch-up instead of an on-time run.
const CATCH_UP_TOLERANCE_MS = 90_000
const RETRY_DELAY_MS = 60_000
const MAX_AUTO_RETRIES = 1

export type ScheduledTaskRunExecutor = Readonly<{
  startRun(request: StartTaskRunRequest): Promise<TaskRun>
  waitForRun(runId: string): Promise<TaskRun>
  cancelRun(runId: string): Promise<TaskRun>
  startNotebookRun?(request: StartScheduledNotebookRunRequest): Promise<ScheduledNotebookRunHandle>
  waitForNotebookRun?(handle: ScheduledNotebookRunHandle): Promise<ScheduledNotebookRunResult>
  cancelNotebookRun?(handle: ScheduledNotebookRunHandle): Promise<void>
  reconcileNotebookRun?(
    request: ReconcileScheduledNotebookRunRequest
  ): Promise<ScheduledNotebookRunResult>
  getNotebookReference?(
    request: ScheduledNotebookReferenceRequest
  ): Promise<ScheduledTaskNotebookReference | null>
}>

export type ScheduledNotebookReferenceRequest = Readonly<{
  taskId: string
  projectId: string
  sessionId: string
}>

export type StartScheduledNotebookRunRequest = Readonly<{
  taskId: string
  projectId: string
  language: ScheduledTaskNotebookLanguage
  code: string
  submissionIdentity: string
}>

export type ScheduledNotebookRunHandle = Readonly<{
  runId: string
  sessionId: string
  projectId: string
  workspaceCwd: string
}>

export type ScheduledNotebookRunResult = Readonly<{
  status: 'running' | 'completed' | 'blocked' | 'failed' | 'cancelled'
  completedAt?: number
  error?: string
  blockedReason?: ScheduledTaskBlockedReason
  summary?: string
  outputFiles?: readonly ScheduledTaskOutputFile[]
  artifacts?: readonly ScheduledTaskArtifactReference[]
  logEvidence?: ScheduledTaskLogEvidence
  resumeHandle?: ScheduledNotebookRunHandle
}>

export type ReconcileScheduledNotebookRunRequest = Readonly<{
  taskId: string
  projectId: string
  runId: string
  sessionId: string
}>

type CompletedScheduledRun = Pick<
  ScheduledNotebookRunResult,
  | 'status'
  | 'completedAt'
  | 'error'
  | 'blockedReason'
  | 'summary'
  | 'outputFiles'
  | 'artifacts'
  | 'logEvidence'
>

export type ScheduledTaskRunSessionEvent = Readonly<{
  phase: 'started' | 'settled'
  sessionId: string
  taskId: string
  taskName: string
}>

export type ScheduledTaskRunFailure = Readonly<{
  taskId: string
  taskName: string
  projectId: string
  runId?: string
  sessionId?: string
  startedAt: number
  completedAt: number
  error?: string
}>

type ScheduledTaskRepositoryPort = Readonly<{
  load(): Promise<ScheduledTask[]>
  replace(tasks: readonly ScheduledTask[]): Promise<void>
}>

type ScheduledTaskServiceOptions = Readonly<{
  repository: ScheduledTaskRepositoryPort
  now?: () => number
  createId?: () => string
  logger?: ReturnType<typeof createLogger>
  resolveSessionGoal?: (
    projectId: string,
    sessionId: string
  ) => Promise<SessionGoalContext | undefined>
  onRunFailed?: (failure: ScheduledTaskRunFailure) => void | Promise<void>
  onRunSession?: (event: ScheduledTaskRunSessionEvent) => void
}>

class ScheduledTaskServiceError extends Error {
  constructor(
    readonly code:
      'not_found' | 'conflict' | 'invalid_request' | 'executor_unavailable' | 'run_in_progress',
    message: string
  ) {
    super(message)
    this.name = 'ScheduledTaskServiceError'
  }
}

const cloneTask = (task: ScheduledTask): ScheduledTask => structuredClone(task)

const sortTasks = (tasks: ScheduledTask[]): ScheduledTask[] =>
  tasks.sort((left, right) => {
    if (left.nextRunAt !== right.nextRunAt) {
      if (left.nextRunAt === undefined) return 1
      if (right.nextRunAt === undefined) return -1
      return left.nextRunAt - right.nextRunAt
    }
    return left.createdAt - right.createdAt
  })

export class ScheduledTaskService {
  private readonly now: () => number
  private readonly createId: () => string
  private readonly logger: ReturnType<typeof createLogger>
  private readonly resolveSessionGoal: ScheduledTaskServiceOptions['resolveSessionGoal']
  private readonly onRunFailed: ScheduledTaskServiceOptions['onRunFailed']
  private readonly onRunSession: ScheduledTaskServiceOptions['onRunSession']
  private tasks: ScheduledTask[] = []
  private executor: ScheduledTaskRunExecutor | undefined
  private initialized: Promise<void> | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private tickRunning = false
  private disposed = false
  private readonly activeRuns = new Map<string, string>()
  private readonly activeNotebookRuns = new Map<string, ScheduledNotebookRunHandle>()
  private readonly cancellationRequested = new Set<string>()

  constructor(
    private readonly repository: ScheduledTaskRepositoryPort,
    options: Omit<ScheduledTaskServiceOptions, 'repository'> = {}
  ) {
    this.now = options.now ?? Date.now
    this.createId = options.createId ?? randomUUID
    this.logger = options.logger ?? createLogger('scheduled-tasks')
    this.resolveSessionGoal = options.resolveSessionGoal
    this.onRunFailed = options.onRunFailed
    this.onRunSession = options.onRunSession
  }

  initialize(executor: ScheduledTaskRunExecutor): Promise<void> {
    if (this.initialized) return this.initialized
    this.executor = executor
    const attempt = this.loadAndNormalize().catch((error) => {
      if (this.initialized === attempt) this.initialized = undefined
      throw error
    })
    this.initialized = attempt
    return attempt
  }

  async dispose(): Promise<void> {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    await this.initialized?.catch(() => undefined)
  }

  async snapshot(): Promise<ScheduledTaskSnapshot> {
    await this.requireInitialized()
    return {
      serverNow: this.now(),
      tasks: sortTasks(this.tasks.map(cloneTask))
    }
  }

  async create(
    request: CreateScheduledTaskRequest,
    options: { goal?: SessionGoalContext } = {}
  ): Promise<ScheduledTaskSnapshot> {
    await this.requireInitialized()
    const now = this.now()
    const action: ScheduledTaskAction = request.action ?? 'chat_prompt'
    const permissionMode: ScheduledTaskPermissionMode =
      request.permissionMode ?? (action === 'notebook_script' ? 'full' : 'confirm')
    assertScheduledTaskActionConfiguration(action, request.notebookScript, permissionMode)
    const task: ScheduledTask = {
      id: this.createId(),
      action,
      ...(request.notebookScript
        ? { notebookScript: structuredClone(request.notebookScript) }
        : {}),
      name: request.name.trim(),
      prompt: request.prompt.trim(),
      projectId: request.projectId,
      cadence: request.cadence,
      ...(request.timeOfDay ? { timeOfDay: request.timeOfDay } : {}),
      ...(request.weekday !== undefined ? { weekday: request.weekday } : {}),
      ...(request.cronExpression ? { cronExpression: request.cronExpression.trim() } : {}),
      ...(request.cadence !== 'once'
        ? { timeZone: request.timeZone ?? resolveSystemTimeZone() }
        : request.timeZone
          ? { timeZone: request.timeZone }
          : {}),
      ...(request.runAt !== undefined ? { runAt: request.runAt } : {}),
      enabled: request.enabled,
      permissionMode,
      autoRetry: request.autoRetry ?? false,
      consecutiveFailures: 0,
      ...(options.goal ? { goal: structuredClone(options.goal) } : {}),
      createdAt: now,
      updatedAt: now,
      recentRuns: []
    }
    task.nextRunAt = task.enabled
      ? (nextScheduledRunAt(task, now) ?? (task.cadence === 'once' ? task.runAt : undefined))
      : undefined
    this.tasks.push(task)
    await this.persist()
    return this.snapshot()
  }

  async resolveGoal(projectId: string, sessionId: string): Promise<SessionGoalContext | undefined> {
    return this.resolveSessionGoal?.(projectId, sessionId)
  }

  async update(request: UpdateScheduledTaskRequest): Promise<ScheduledTaskSnapshot> {
    await this.requireInitialized()
    const task = this.requireTask(request.id)
    if (task.updatedAt !== request.expectedUpdatedAt) {
      throw new ScheduledTaskServiceError(
        'conflict',
        'This scheduled task changed elsewhere. Refresh before saving.'
      )
    }
    if (this.activeRuns.has(task.id)) {
      throw new ScheduledTaskServiceError(
        'run_in_progress',
        'Wait for the current run to finish before editing this scheduled task.'
      )
    }
    const now = this.now()
    const action: ScheduledTaskAction = request.action ?? task.action ?? 'chat_prompt'
    const notebookScript =
      action === 'notebook_script'
        ? (request.notebookScript ??
          (request.action === undefined ? task.notebookScript : undefined))
        : undefined
    const permissionMode: ScheduledTaskPermissionMode =
      request.permissionMode ?? task.permissionMode ?? 'confirm'
    // Validate the request intent as well as the persisted candidate. In particular, a Chat
    // update must not silently carry a Notebook script from either the old task or this request.
    assertScheduledTaskActionConfiguration(
      action,
      request.notebookScript ?? notebookScript,
      permissionMode
    )
    const candidate = structuredClone(task)
    Object.assign(candidate, {
      action,
      name: request.name.trim(),
      prompt: request.prompt.trim(),
      projectId: request.projectId,
      cadence: request.cadence,
      timeOfDay: request.timeOfDay,
      weekday: request.weekday,
      cronExpression: request.cronExpression,
      timeZone:
        request.timeZone ?? (request.cadence === 'once' ? undefined : resolveSystemTimeZone()),
      runAt: request.runAt,
      enabled: request.enabled,
      permissionMode,
      autoRetry: request.autoRetry ?? task.autoRetry,
      archivedAt: request.archivedAt,
      updatedAt: now
    })
    if (action === 'notebook_script' && notebookScript !== undefined) {
      candidate.notebookScript = structuredClone(notebookScript)
    } else {
      delete candidate.notebookScript
    }
    for (const field of [
      'timeOfDay',
      'weekday',
      'cronExpression',
      'runAt',
      'archivedAt'
    ] as const) {
      if (candidate[field] === undefined) delete candidate[field]
    }
    candidate.nextRunAt =
      candidate.enabled && candidate.archivedAt === undefined
        ? (nextScheduledRunAt(candidate, now) ?? candidate.runAt)
        : undefined
    if (candidate.nextRunAt === undefined) delete candidate.nextRunAt
    const validated = scheduledTaskSchema.safeParse(candidate)
    if (!validated.success) {
      throw new ScheduledTaskServiceError(
        'invalid_request',
        validated.error.issues[0]?.message ?? 'The scheduled task is invalid.'
      )
    }
    const nextTask = validated.data
    const nextTasks = this.tasks.map((current) => (current === task ? nextTask : current))
    // The durable snapshot must succeed before this operation exposes any new in-memory state.
    // A failed write therefore leaves both the existing task and the persisted store untouched.
    await this.persist(nextTasks)
    // Another operation (a scheduled run or a newer edit) may have changed or removed the task
    // while the write was in flight. Commit into the original object only when it is still current,
    // so an active run's captured reference stays valid and later writers are never clobbered.
    if (
      this.tasks.includes(task) &&
      !this.activeRuns.has(task.id) &&
      task.updatedAt === request.expectedUpdatedAt
    ) {
      for (const field of Object.keys(task) as Array<keyof ScheduledTask>) {
        if (!(field in nextTask)) delete task[field]
      }
      Object.assign(task, nextTask)
    }
    return this.snapshot()
  }

  async delete(request: DeleteScheduledTaskRequest): Promise<ScheduledTaskSnapshot> {
    await this.requireInitialized()
    const task = this.requireTask(request.id)
    if (task.updatedAt !== request.expectedUpdatedAt) {
      throw new ScheduledTaskServiceError(
        'conflict',
        'This scheduled task changed elsewhere. Refresh before deleting.'
      )
    }
    if (this.activeRuns.has(task.id)) {
      throw new ScheduledTaskServiceError(
        'run_in_progress',
        'Cancel the current run before deleting this scheduled task.'
      )
    }
    this.tasks = this.tasks.filter((candidate) => candidate.id !== task.id)
    await this.persist()
    return this.snapshot()
  }

  async runNow(request: ScheduledTaskActionRequest): Promise<ScheduledTaskSnapshot> {
    await this.requireInitialized()
    const task = this.requireTask(request.id)
    if (task.archivedAt !== undefined) {
      throw new ScheduledTaskServiceError(
        'invalid_request',
        'Restore this scheduled task before running it.'
      )
    }
    if (this.activeRuns.has(task.id)) {
      throw new ScheduledTaskServiceError(
        'run_in_progress',
        'This scheduled task is already running.'
      )
    }
    this.beginRun(task)
    return this.snapshot()
  }

  async cancelRun(request: ScheduledTaskActionRequest): Promise<ScheduledTaskSnapshot> {
    await this.requireInitialized()
    const task = this.requireTask(request.id)
    const runId = this.activeRuns.get(task.id)
    if (!runId) {
      throw new ScheduledTaskServiceError('invalid_request', 'This scheduled task is not running.')
    }
    if (runId === 'pending') {
      this.cancellationRequested.add(task.id)
      return this.snapshot()
    }
    const executor = this.requireExecutor()
    if (task.action === 'notebook_script') {
      const handle = this.activeNotebookRuns.get(task.id)
      if (!handle || !executor.cancelNotebookRun) {
        throw new ScheduledTaskServiceError(
          'executor_unavailable',
          'Notebook task cancellation is not available.'
        )
      }
      await executor.cancelNotebookRun(handle)
    } else {
      await executor.cancelRun(runId)
    }
    return this.snapshot()
  }

  async getNotebookReference(
    request: ScheduledTaskNotebookReferenceRequest
  ): Promise<ScheduledTaskNotebookReference | null> {
    await this.requireInitialized()
    const task = this.requireTask(request.id)
    if (task.action !== 'notebook_script') return null
    const sessionId =
      (request.runId
        ? task.recentRuns.find((run) => run.runId === request.runId)?.sessionId
        : undefined) ??
      task.lastSessionId ??
      `${SCHEDULED_TASK_NOTEBOOK_SESSION_PREFIX}${task.id}`
    if (!this.executor?.getNotebookReference) return null
    return this.executor.getNotebookReference({
      taskId: task.id,
      projectId: task.projectId,
      sessionId
    })
  }

  private async loadAndNormalize(): Promise<void> {
    const now = this.now()
    this.tasks = await this.repository.load()
    for (const task of this.tasks) {
      task.action ??= 'chat_prompt'
      assertScheduledTaskActionConfiguration(
        task.action,
        task.notebookScript,
        task.permissionMode ?? 'confirm'
      )
      if (task.lastStatus === 'running') {
        await this.reconcileRestartedRun(task, now)
      }
      if (task.cadence !== 'once' && task.timeZone === undefined) {
        task.timeZone = resolveSystemTimeZone()
      }
      task.permissionMode ??= 'confirm'
      if (task.cadence === 'once' && task.lastStatus !== undefined) {
        task.enabled = false
      }
      task.nextRunAt =
        task.enabled && task.archivedAt === undefined
          ? (task.nextRunAt ?? nextScheduledRunAt(task, now) ?? task.runAt)
          : undefined
    }
    await this.persist()
    if (!this.disposed) this.scheduleTick(1_000)
  }

  private scheduleTick(delayMs: number): void {
    if (this.disposed) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.tick()
    }, delayMs)
    this.timer.unref?.()
  }

  private async tick(): Promise<void> {
    if (this.disposed || this.tickRunning) return
    this.tickRunning = true
    try {
      const now = this.now()
      const due = sortTasks(
        this.tasks.filter(
          (task) =>
            task.enabled &&
            task.archivedAt === undefined &&
            task.nextRunAt !== undefined &&
            task.nextRunAt <= now &&
            !this.activeRuns.has(task.id)
        )
      )
      for (const task of due) {
        if (this.disposed) break
        this.beginRun(task, { scheduledAt: task.nextRunAt })
      }
    } catch (error) {
      this.logger.warn('scheduled task tick failed', diagnosticErrorFields(error))
    } finally {
      this.tickRunning = false
      this.scheduleTick(TICK_INTERVAL_MS)
    }
  }

  private beginRun(task: ScheduledTask, options: { scheduledAt?: number } = {}): void {
    const executor = this.requireExecutor()
    const now = this.now()
    const scheduledAt = options.scheduledAt
    const missed = scheduledAt !== undefined && now - scheduledAt > CATCH_UP_TOLERANCE_MS
    task.lastRunAt = now
    task.lastStatus = 'running'
    delete task.lastFailureCode
    delete task.lastError
    task.lastCompletedAt = undefined
    task.updatedAt = now
    task.nextRunAt =
      task.enabled && task.archivedAt === undefined ? nextScheduledRunAt(task, now) : undefined
    this.activeRuns.set(task.id, 'pending')
    const runRecord: ScheduledTaskRunRecord = {
      action: task.action ?? 'chat_prompt',
      status: 'running',
      startedAt: now,
      ...(scheduledAt !== undefined ? { scheduledAt } : {}),
      ...(missed ? { missed: true } : {})
    }
    task.recentRuns = [runRecord, ...(task.recentRuns ?? [])].slice(0, 10)
    const operation = (async () => {
      let runId: string | undefined
      try {
        let completed: CompletedScheduledRun
        if (task.action === 'notebook_script') {
          const script = task.notebookScript
          if (!script || !executor.startNotebookRun || !executor.waitForNotebookRun) {
            throw new ScheduledTaskServiceError(
              'executor_unavailable',
              'Notebook scheduled execution is not available.'
            )
          }
          const handle = await executor.startNotebookRun({
            taskId: task.id,
            projectId: task.projectId,
            language: script.language,
            code: script.code,
            submissionIdentity: `scheduled-task:${task.id}:${randomUUID()}`
          })
          runId = handle.runId
          this.activeRuns.set(task.id, handle.runId)
          this.activeNotebookRuns.set(task.id, handle)
          task.lastRunId = handle.runId
          task.lastSessionId = handle.sessionId
          runRecord.runId = handle.runId
          runRecord.sessionId = handle.sessionId
          await this.persist()
          this.observeRunSession('started', task, handle.sessionId)
          if (this.cancellationRequested.delete(task.id)) {
            await executor.cancelNotebookRun?.(handle)
          }
          completed = await executor.waitForNotebookRun(handle)
        } else {
          const permissionProfile = permissionProfileFor(task.permissionMode ?? 'confirm')
          const run = await executor.startRun({
            project: task.projectId,
            prompt: task.prompt,
            ...(task.goal ? { goal: task.goal } : {}),
            permissionProfile,
            ...(task.permissionMode === 'confirm' ? {} : { permissionPrompts: 'none' as const })
          })
          runId = run.id
          this.activeRuns.set(task.id, run.id)
          task.lastRunId = run.id
          task.lastSessionId = run.sessionId
          runRecord.runId = run.id
          runRecord.sessionId = run.sessionId
          await this.persist()
          this.observeRunSession('started', task, run.sessionId)
          if (this.cancellationRequested.delete(task.id)) {
            await executor.cancelRun(run.id)
          }
          const finished = await executor.waitForRun(run.id)
          const artifacts = finished.artifacts
            .slice(0, 50)
            .map((artifact): ScheduledTaskArtifactReference => ({
              artifactId: artifact.artifactId ?? artifact.id,
              ...(artifact.versionId ? { versionId: artifact.versionId } : {}),
              name: artifact.name,
              ...(artifact.mimeType ? { mimeType: artifact.mimeType } : {}),
              ...(artifact.size !== undefined ? { size: artifact.size } : {}),
              ...(artifact.checksum ? { checksum: artifact.checksum } : {})
            }))
          completed = {
            status: finished.status,
            ...(finished.completedAt !== undefined || finished.cancelledAt !== undefined
              ? { completedAt: finished.completedAt ?? finished.cancelledAt }
              : {}),
            ...(finished.error ? { error: finished.error } : {}),
            ...(finished.blockedReason ? { blockedReason: finished.blockedReason } : {}),
            ...(finished.output ? { summary: finished.output.slice(0, 4_000) } : {}),
            ...(artifacts.length ? { artifacts } : {})
          }
        }
        this.applyCompletion(task, runRecord, completed)
      } catch (error) {
        this.failRun(task, runRecord, toErrorMessage(error))
        this.logger.warn('scheduled task run failed', {
          taskId: task.id,
          runId,
          ...diagnosticErrorFields(error)
        })
      } finally {
        if (runRecord.sessionId) this.observeRunSession('settled', task, runRecord.sessionId)
        if (task.cadence === 'once') {
          task.enabled = false
          task.nextRunAt = undefined
        }
        task.updatedAt = this.now()
        this.cancellationRequested.delete(task.id)
        this.activeRuns.delete(task.id)
        this.activeNotebookRuns.delete(task.id)
        await this.persist().catch((error) => {
          this.logger.warn('scheduled task status persist failed', diagnosticErrorFields(error))
        })
      }
    })()
    void operation
  }

  private async reconcileRestartedRun(task: ScheduledTask, now: number): Promise<void> {
    const runRecord = this.runningRunRecord(task, now)
    const executor = this.executor
    if (
      task.action === 'notebook_script' &&
      task.lastRunId &&
      task.lastSessionId &&
      executor?.reconcileNotebookRun &&
      executor.waitForNotebookRun
    ) {
      try {
        const reconciled = await executor.reconcileNotebookRun({
          taskId: task.id,
          projectId: task.projectId,
          runId: task.lastRunId,
          sessionId: task.lastSessionId
        })
        if (reconciled.status === 'running' && reconciled.resumeHandle) {
          const handle = reconciled.resumeHandle
          this.activeRuns.set(task.id, handle.runId)
          this.activeNotebookRuns.set(task.id, handle)
          task.lastRunId = handle.runId
          task.lastSessionId = handle.sessionId
          runRecord.runId = handle.runId
          runRecord.sessionId = handle.sessionId
          this.continueReattachedNotebookRun(task, runRecord, handle)
          return
        }
        this.applyCompletion(task, runRecord, reconciled)
        return
      } catch (error) {
        this.logger.warn('scheduled Notebook restart reconciliation failed', {
          taskId: task.id,
          runId: task.lastRunId,
          ...diagnosticErrorFields(error)
        })
      }
    }
    this.markAppClosed(task, runRecord, now)
  }

  private runningRunRecord(task: ScheduledTask, now: number): ScheduledTaskRunRecord {
    const existing = task.recentRuns?.find((run) => run.status === 'running')
    if (existing) return existing
    const created: ScheduledTaskRunRecord = {
      action: task.action ?? 'chat_prompt',
      status: 'running',
      startedAt: task.lastRunAt ?? now,
      ...(task.lastRunId ? { runId: task.lastRunId } : {}),
      ...(task.lastSessionId ? { sessionId: task.lastSessionId } : {})
    }
    task.recentRuns = [created, ...(task.recentRuns ?? [])].slice(0, 10)
    return created
  }

  private continueReattachedNotebookRun(
    task: ScheduledTask,
    runRecord: ScheduledTaskRunRecord,
    handle: ScheduledNotebookRunHandle
  ): void {
    const executor = this.executor
    if (!executor?.waitForNotebookRun) return
    void (async () => {
      try {
        const completed = await executor.waitForNotebookRun!(handle)
        this.applyCompletion(task, runRecord, completed)
      } catch (error) {
        this.failRun(task, runRecord, toErrorMessage(error))
        this.logger.warn('reattached scheduled Notebook run failed', {
          taskId: task.id,
          runId: handle.runId,
          ...diagnosticErrorFields(error)
        })
      } finally {
        if (runRecord.sessionId) this.observeRunSession('settled', task, runRecord.sessionId)
        if (task.cadence === 'once') {
          task.enabled = false
          task.nextRunAt = undefined
        }
        task.updatedAt = this.now()
        this.cancellationRequested.delete(task.id)
        this.activeRuns.delete(task.id)
        this.activeNotebookRuns.delete(task.id)
        await this.persist().catch((error) => {
          this.logger.warn('scheduled task status persist failed', diagnosticErrorFields(error))
        })
      }
    })()
  }

  private applyCompletion(
    task: ScheduledTask,
    runRecord: ScheduledTaskRunRecord,
    completed: CompletedScheduledRun
  ): void {
    const status = completed.status === 'running' ? 'failed' : completed.status
    task.lastStatus = status
    task.lastCompletedAt = completed.completedAt ?? this.now()
    delete task.lastFailureCode
    if (status === 'failed') task.lastError = completed.error ?? 'The run failed.'
    else delete task.lastError
    this.copyRunDetails(runRecord, completed)
    if (status === 'completed' || status === 'cancelled' || status === 'blocked')
      task.consecutiveFailures = 0
    runRecord.status = status
    runRecord.completedAt = task.lastCompletedAt
    if (task.lastError === undefined) delete runRecord.error
    else runRecord.error = task.lastError
    if (status === 'failed') {
      this.handleFailure(task, runRecord)
      this.notifyRunFailure(task, runRecord, task.lastError)
    }
  }

  private failRun(task: ScheduledTask, runRecord: ScheduledTaskRunRecord, message: string): void {
    task.lastStatus = 'failed'
    task.lastCompletedAt = this.now()
    delete task.lastFailureCode
    task.lastError = message
    runRecord.status = 'failed'
    runRecord.completedAt = task.lastCompletedAt
    runRecord.error = message
    this.handleFailure(task, runRecord)
    this.notifyRunFailure(task, runRecord, message)
  }

  private copyRunDetails(
    runRecord: ScheduledTaskRunRecord,
    completed: CompletedScheduledRun
  ): void {
    if (completed.summary) runRecord.summary = completed.summary
    if (completed.outputFiles?.length) {
      runRecord.outputFiles = structuredClone([...completed.outputFiles])
    }
    if (completed.artifacts?.length) {
      runRecord.artifacts = structuredClone([...completed.artifacts])
    }
    if (completed.logEvidence) {
      runRecord.logEvidence = structuredClone(completed.logEvidence)
    }
    if (completed.blockedReason) runRecord.blockedReason = completed.blockedReason
  }

  private markAppClosed(task: ScheduledTask, runRecord: ScheduledTaskRunRecord, now: number): void {
    task.lastStatus = 'failed'
    task.lastFailureCode = 'app-closed'
    task.lastError = APP_CLOSED_MESSAGE
    task.lastCompletedAt = now
    runRecord.status = 'failed'
    runRecord.completedAt = now
    runRecord.error = APP_CLOSED_MESSAGE
  }

  private observeRunSession(
    phase: ScheduledTaskRunSessionEvent['phase'],
    task: ScheduledTask,
    sessionId: string
  ): void {
    if (!this.onRunSession) return
    try {
      this.onRunSession({ phase, sessionId, taskId: task.id, taskName: task.name })
    } catch (error) {
      this.logger.warn('scheduled task run-session observer failed', {
        taskId: task.id,
        ...diagnosticErrorFields(error)
      })
    }
  }

  private handleFailure(task: ScheduledTask, runRecord: ScheduledTaskRunRecord): void {
    task.consecutiveFailures = Math.min((task.consecutiveFailures ?? 0) + 1, 10)
    if (
      task.autoRetry &&
      task.cadence !== 'once' &&
      task.consecutiveFailures <= MAX_AUTO_RETRIES &&
      task.enabled &&
      task.archivedAt === undefined
    ) {
      task.nextRunAt = this.now() + RETRY_DELAY_MS
      runRecord.retryScheduled = true
    }
  }

  private notifyRunFailure(
    task: ScheduledTask,
    runRecord: ScheduledTaskRunRecord,
    error: string | undefined
  ): void {
    if (runRecord.retryScheduled || !this.onRunFailed) return
    const failure: ScheduledTaskRunFailure = {
      taskId: task.id,
      taskName: task.name,
      projectId: task.projectId,
      ...(runRecord.runId ? { runId: runRecord.runId } : {}),
      ...(runRecord.sessionId ? { sessionId: runRecord.sessionId } : {}),
      startedAt: runRecord.startedAt,
      completedAt: task.lastCompletedAt ?? this.now(),
      ...(error ? { error } : {})
    }
    void Promise.resolve()
      .then(() => this.onRunFailed?.(failure))
      .catch((notificationError) => {
        this.logger.warn('scheduled task failure notification failed', {
          taskId: task.id,
          ...diagnosticErrorFields(notificationError)
        })
      })
  }

  private requireTask(id: string): ScheduledTask {
    const task = this.tasks.find((candidate) => candidate.id === id)
    if (!task) throw new ScheduledTaskServiceError('not_found', 'Scheduled task not found.')
    return task
  }

  private requireExecutor(): ScheduledTaskRunExecutor {
    if (!this.executor) {
      throw new ScheduledTaskServiceError(
        'executor_unavailable',
        'Scheduled execution is not available yet.'
      )
    }
    return this.executor
  }

  private async requireInitialized(): Promise<void> {
    await this.initialized
    if (this.disposed) {
      throw new ScheduledTaskServiceError(
        'executor_unavailable',
        'Scheduled tasks are shutting down.'
      )
    }
  }

  private persist(tasks: readonly ScheduledTask[] = this.tasks): Promise<void> {
    return this.repository.replace(tasks.map(cloneTask))
  }
}

const permissionProfileFor = (mode: ScheduledTaskPermissionMode): 'full' | 'ask' =>
  mode === 'full' ? 'full' : 'ask'

const assertScheduledTaskActionConfiguration = (
  action: ScheduledTaskAction,
  notebookScript: ScheduledTaskNotebookScript | undefined,
  permissionMode: ScheduledTaskPermissionMode
): void => {
  if (action === 'chat_prompt') {
    if (notebookScript !== undefined) {
      throw new ScheduledTaskServiceError(
        'invalid_request',
        'Notebook scripts are only valid for Notebook script tasks.'
      )
    }
    return
  }
  if (!notebookScript) {
    throw new ScheduledTaskServiceError(
      'invalid_request',
      'A Notebook task needs a language and script.'
    )
  }
  if (permissionMode !== 'full') {
    throw new ScheduledTaskServiceError(
      'invalid_request',
      'Unattended Notebook scripts require Full access.'
    )
  }
}

export { ScheduledTaskServiceError }

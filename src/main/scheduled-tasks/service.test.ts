import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { scheduledTaskSchema, type ScheduledTask } from '../../shared/scheduled-tasks'
import type { StartTaskRunRequest, TaskRun } from '../../shared/task-api'
import type { SessionGoalContext } from '../../shared/session-goal'

import { FileScheduledTaskRepository } from './repository'
import {
  ScheduledTaskService,
  ScheduledTaskServiceError,
  type ScheduledTaskRunExecutor,
  type ScheduledTaskRunFailure,
  type ScheduledTaskRunSessionEvent
} from './service'

class MemoryRepository {
  tasks: ScheduledTask[] = []

  async load(): Promise<ScheduledTask[]> {
    return structuredClone(this.tasks)
  }

  async replace(tasks: readonly ScheduledTask[]): Promise<void> {
    this.tasks = structuredClone([...tasks])
  }
}

const run = (overrides: Partial<TaskRun> = {}): TaskRun => ({
  id: 'run-1',
  sessionId: 'session-1',
  projectId: 'project-1',
  cwd: 'D:/research',
  status: 'completed',
  startedAt: 1,
  completedAt: 2,
  artifacts: [],
  preferredComputeHostIds: [],
  ...overrides
})

const createDeferred = <Value>() => {
  let resolve!: (value: Value) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<Value>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const createHarness = (
  now = new Date(2026, 0, 5, 8, 0).getTime(),
  options: {
    onRunFailed?: (failure: ScheduledTaskRunFailure) => void | Promise<void>
    onRunSession?: (event: ScheduledTaskRunSessionEvent) => void
    resolveSessionGoal?: (
      projectId: string,
      sessionId: string
    ) => Promise<SessionGoalContext | undefined>
  } = {}
) => {
  const repository = new MemoryRepository()
  let currentNow = now
  const executor = {
    startRun: vi.fn(async (request: StartTaskRunRequest) => run({ projectId: request.project })),
    waitForRun: vi.fn<ScheduledTaskRunExecutor['waitForRun']>(async () => run()),
    cancelRun: vi.fn(async () => run({ status: 'cancelled', cancelledAt: 2 }))
  }
  let id = 0
  const service = new ScheduledTaskService(repository, {
    now: () => currentNow,
    createId: () => `task-${++id}`,
    resolveSessionGoal: options.resolveSessionGoal,
    onRunFailed: options.onRunFailed,
    onRunSession: options.onRunSession
  })
  return {
    repository,
    executor,
    service,
    setNow: (nextNow: number) => {
      currentNow = nextNow
    }
  }
}

const createRequest = (overrides: Record<string, unknown> = {}) => ({
  name: 'Weekly evidence scan',
  prompt: 'Review the latest evidence for the active research question.',
  projectId: 'project-1',
  cadence: 'daily' as const,
  timeOfDay: '09:00',
  enabled: true,
  autoRetry: false,
  consecutiveFailures: 0,
  ...overrides
})

describe('ScheduledTaskService', () => {
  it('creates, edits, pauses, and deletes a task with revision conflicts', async () => {
    const { service, executor, repository, setNow } = createHarness()
    try {
      await service.initialize(executor)
      const created = await service.create(createRequest())
      const task = created.tasks[0]

      expect(task.name).toBe('Weekly evidence scan')
      expect(task.nextRunAt).toBe(new Date(2026, 0, 5, 9).getTime())
      expect(repository.tasks).toHaveLength(1)

      setNow(new Date(2026, 0, 5, 8, 1).getTime())
      const updated = await service.update({
        ...createRequest({ name: 'Daily evidence scan', enabled: false }),
        id: task.id,
        expectedUpdatedAt: task.updatedAt
      })
      expect(updated.tasks[0]).toMatchObject({ name: 'Daily evidence scan', enabled: false })
      expect(updated.tasks[0].nextRunAt).toBeUndefined()

      await expect(
        service.update({
          ...createRequest({ name: 'Stale edit' }),
          id: task.id,
          expectedUpdatedAt: task.updatedAt
        })
      ).rejects.toMatchObject({ code: 'conflict' } satisfies Partial<ScheduledTaskServiceError>)

      const current = updated.tasks[0]
      await expect(
        service.delete({ id: current.id, expectedUpdatedAt: task.updatedAt })
      ).rejects.toMatchObject({ code: 'conflict' } satisfies Partial<ScheduledTaskServiceError>)
      const deleted = await service.delete({
        id: current.id,
        expectedUpdatedAt: current.updatedAt
      })
      expect(deleted.tasks).toEqual([])
    } finally {
      await service.dispose()
    }
  })

  it('records a manual run and its session', async () => {
    const { service, executor } = createHarness()
    try {
      await service.initialize(executor)
      const created = await service.create(createRequest())
      const task = created.tasks[0]

      const running = await service.runNow({ id: task.id })
      expect(running.tasks[0].lastStatus).toBe('running')
      expect(executor.startRun).toHaveBeenCalledWith({
        project: 'project-1',
        prompt: 'Review the latest evidence for the active research question.',
        permissionProfile: 'ask'
      })

      await new Promise((resolve) => setTimeout(resolve, 0))
      const completed = await service.snapshot()
      expect(completed.tasks[0]).toMatchObject({
        lastStatus: 'completed',
        lastRunId: 'run-1',
        lastSessionId: 'session-1'
      })
    } finally {
      await service.dispose()
    }
  })

  it('runs Notebook scripts through the background Notebook executor', async () => {
    const { service, executor } = createHarness()
    const startNotebookRun = vi.fn(
      async (
        request: Parameters<NonNullable<ScheduledTaskRunExecutor['startNotebookRun']>>[0]
      ) => ({
        runId: 'notebook-run-1',
        sessionId: `scheduled-task-${request.taskId}`,
        projectId: request.projectId,
        workspaceCwd: `D:/scheduled-tasks/${request.taskId}`
      })
    )
    const waitForNotebookRun = vi.fn(async () => ({
      status: 'completed' as const,
      completedAt: 2
    }))
    const cancelNotebookRun = vi.fn(async () => undefined)
    try {
      await service.initialize({
        ...executor,
        startNotebookRun,
        waitForNotebookRun,
        cancelNotebookRun
      })
      const created = await service.create(
        createRequest({
          action: 'notebook_script',
          notebookScript: { language: 'python', code: 'print("scheduled")' },
          permissionMode: 'full'
        })
      )
      const task = created.tasks[0]

      await service.runNow({ id: task.id })
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(executor.startRun).not.toHaveBeenCalled()
      expect(startNotebookRun).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: task.id,
          projectId: 'project-1',
          language: 'python',
          code: 'print("scheduled")'
        })
      )
      expect(waitForNotebookRun).toHaveBeenCalledOnce()
      const completed = await service.snapshot()
      expect(completed.tasks[0]).toMatchObject({
        action: 'notebook_script',
        lastStatus: 'completed',
        lastRunId: 'notebook-run-1',
        lastSessionId: `scheduled-task-${task.id}`,
        recentRuns: [
          expect.objectContaining({
            action: 'notebook_script',
            runId: 'notebook-run-1',
            status: 'completed'
          })
        ]
      })
    } finally {
      await service.dispose()
    }
  })

  it('resolves a scheduled Notebook run by runId and rejects chat tasks', async () => {
    const { service, executor } = createHarness()
    const reference = {
      projectId: 'project-1',
      sessionId: 'scheduled-task-task-1',
      workspaceCwd: 'D:/scheduled-tasks/task-1',
      notebookSessionRoot: 'D:/scheduled-tasks/task-1/notebook',
      dataRoot: 'D:/scheduled-tasks/task-1/data',
      runtimeRoot: 'D:/scheduled-tasks/task-1/runtime',
      runJsonPath: 'D:/scheduled-tasks/task-1/notebook/run.json'
    }
    const getNotebookReference = vi.fn(async () => reference)
    try {
      await service.initialize({
        ...executor,
        startNotebookRun: vi.fn(async (request) => ({
          runId: 'notebook-run-1',
          sessionId: `scheduled-task-${request.taskId}`,
          projectId: request.projectId,
          workspaceCwd: `D:/scheduled-tasks/${request.taskId}`
        })),
        waitForNotebookRun: vi.fn(async () => ({ status: 'completed' as const })),
        cancelNotebookRun: vi.fn(async () => undefined),
        getNotebookReference
      })
      const task = (
        await service.create(
          createRequest({
            action: 'notebook_script',
            notebookScript: { language: 'python', code: 'print(1)' },
            permissionMode: 'full'
          })
        )
      ).tasks[0]
      await service.runNow({ id: task.id })
      await vi.waitFor(async () =>
        expect((await service.snapshot()).tasks[0]?.lastStatus).toBe('completed')
      )

      await expect(
        service.getNotebookReference({ id: task.id, runId: 'notebook-run-1' })
      ).resolves.toEqual(reference)
      expect(getNotebookReference).toHaveBeenCalledWith({
        taskId: task.id,
        projectId: 'project-1',
        sessionId: `scheduled-task-${task.id}`
      })

      const chat = (await service.create(createRequest({ name: 'Chat task' }))).tasks.find(
        (candidate) => candidate.id !== task.id
      )!
      await expect(service.getNotebookReference({ id: chat.id })).resolves.toBeNull()
    } finally {
      await service.dispose()
    }
  })

  it('persists Notebook result summary, output files, and Artifact references', async () => {
    const { service, executor } = createHarness()
    const startNotebookRun = vi.fn(async () => ({
      runId: 'notebook-run-1',
      sessionId: 'scheduled-task-task-1',
      projectId: 'project-1',
      workspaceCwd: 'D:/scheduled-tasks/task-1'
    }))
    const waitForNotebookRun = vi.fn(async () => ({
      status: 'completed' as const,
      completedAt: 2,
      summary: 'line 1\nline 2',
      outputFiles: [
        {
          name: 'out.csv',
          relativePath: 'data/out.csv',
          size: 5,
          checksum: 'abc123'
        }
      ],
      artifacts: [
        {
          artifactId: 'artifact-1',
          versionId: 'version-1',
          name: 'out.csv',
          mimeType: 'text/csv'
        }
      ]
    }))
    try {
      await service.initialize({
        ...executor,
        startNotebookRun,
        waitForNotebookRun,
        cancelNotebookRun: vi.fn(async () => undefined)
      })
      const task = (
        await service.create(
          createRequest({
            action: 'notebook_script',
            notebookScript: { language: 'python', code: 'print("scheduled")' },
            permissionMode: 'full'
          })
        )
      ).tasks[0]

      await service.runNow({ id: task.id })
      await vi.waitFor(async () =>
        expect((await service.snapshot()).tasks[0].recentRuns[0]).toMatchObject({
          status: 'completed',
          summary: 'line 1\nline 2',
          outputFiles: [expect.objectContaining({ name: 'out.csv' })],
          artifacts: [expect.objectContaining({ artifactId: 'artifact-1' })]
        })
      )
    } finally {
      await service.dispose()
    }
  })

  it('reconciles a completed Notebook run after restart instead of marking it app-closed', async () => {
    const { service, executor, repository } = createHarness()
    repository.tasks = [
      {
        ...createRequest({
          action: 'notebook_script',
          notebookScript: { language: 'python', code: 'print(1)' },
          permissionMode: 'full'
        }),
        id: 'task-notebook',
        createdAt: 1,
        updatedAt: 2,
        lastRunAt: 2,
        lastStatus: 'running',
        lastRunId: 'notebook-run-1',
        lastSessionId: 'scheduled-task-task-notebook',
        recentRuns: [
          {
            action: 'notebook_script',
            runId: 'notebook-run-1',
            sessionId: 'scheduled-task-task-notebook',
            status: 'running',
            startedAt: 2
          }
        ]
      }
    ]
    const reconcileNotebookRun = vi.fn(async () => ({
      status: 'completed' as const,
      completedAt: 99,
      summary: 'reconciled result',
      outputFiles: [{ name: 'plot.png', relativePath: 'figures/plot.png', size: 42 }]
    }))
    try {
      await service.initialize({
        ...executor,
        reconcileNotebookRun,
        waitForNotebookRun: vi.fn(async () => ({ status: 'completed' as const, completedAt: 99 }))
      })
      const snapshot = await service.snapshot()
      expect(reconcileNotebookRun).toHaveBeenCalledWith({
        taskId: 'task-notebook',
        projectId: 'project-1',
        runId: 'notebook-run-1',
        sessionId: 'scheduled-task-task-notebook'
      })
      expect(snapshot.tasks[0]).toMatchObject({
        lastStatus: 'completed',
        lastRunId: 'notebook-run-1',
        lastCompletedAt: 99,
        recentRuns: [
          expect.objectContaining({
            status: 'completed',
            summary: 'reconciled result',
            outputFiles: [expect.objectContaining({ name: 'plot.png' })]
          })
        ]
      })
      expect(snapshot.tasks[0]).not.toHaveProperty('lastFailureCode')
    } finally {
      await service.dispose()
    }
  })

  it('reattaches a still-running Notebook run after restart and records its completion', async () => {
    const { service, executor, repository } = createHarness()
    repository.tasks = [
      {
        ...createRequest({
          action: 'notebook_script',
          notebookScript: { language: 'r', code: 'print(2)' },
          permissionMode: 'full'
        }),
        id: 'task-notebook',
        createdAt: 1,
        updatedAt: 2,
        lastRunAt: 2,
        lastStatus: 'running',
        lastRunId: 'notebook-run-1',
        lastSessionId: 'scheduled-task-task-notebook',
        recentRuns: []
      }
    ]
    const completion = createDeferred<{
      status: 'completed'
      completedAt: number
      summary: string
    }>()
    const handle = {
      runId: 'notebook-run-1',
      sessionId: 'scheduled-task-task-notebook',
      projectId: 'project-1',
      workspaceCwd: 'D:/scheduled-tasks/task-notebook'
    }
    const reconcileNotebookRun = vi.fn(async () => ({
      status: 'running' as const,
      resumeHandle: handle
    }))
    const waitForNotebookRun = vi.fn(() => completion.promise)
    try {
      await service.initialize({
        ...executor,
        reconcileNotebookRun,
        waitForNotebookRun
      })
      expect((await service.snapshot()).tasks[0].lastStatus).toBe('running')
      completion.resolve({
        status: 'completed',
        completedAt: 100,
        summary: 'finished after reattach'
      })
      await vi.waitFor(async () =>
        expect((await service.snapshot()).tasks[0]).toMatchObject({
          lastStatus: 'completed',
          lastCompletedAt: 100,
          recentRuns: [
            expect.objectContaining({
              runId: 'notebook-run-1',
              status: 'completed',
              summary: 'finished after reattach'
            })
          ]
        })
      )
      expect(waitForNotebookRun).toHaveBeenCalledWith(handle)
    } finally {
      await service.dispose()
    }
  })

  it('defaults a Notebook script task to Full access when permissionMode is omitted', async () => {
    const { service, executor } = createHarness()
    try {
      await service.initialize(executor)
      const created = await service.create(
        createRequest({
          action: 'notebook_script',
          notebookScript: { language: 'python', code: 'print("default")' }
        })
      )
      expect(created.tasks[0]).toMatchObject({
        action: 'notebook_script',
        permissionMode: 'full'
      })
    } finally {
      await service.dispose()
    }
  })

  it('refuses unattended Notebook scripts without Full access', async () => {
    const { service, executor } = createHarness()
    try {
      await service.initialize(executor)
      await expect(
        service.create(
          createRequest({
            action: 'notebook_script',
            notebookScript: { language: 'r', code: 'print(1)' },
            permissionMode: 'confirm'
          })
        )
      ).rejects.toMatchObject({ code: 'invalid_request' })
    } finally {
      await service.dispose()
    }
  })

  it('freezes the Session goal at creation and reuses that snapshot for every run', async () => {
    const { service, executor } = createHarness()
    const sourceGoal: SessionGoalContext = {
      objective: 'Resolve the contested mechanism.',
      successCriteria: 'Evidence table\nReproducible analysis',
      constraints: 'Use only open-access sources.'
    }
    try {
      await service.initialize(executor)
      const task = (await service.create(createRequest(), { goal: sourceGoal })).tasks[0]
      expect(task.goal).toEqual(sourceGoal)

      sourceGoal.objective = 'A later edit in the creating Session.'
      expect((await service.snapshot()).tasks[0].goal).toEqual({
        objective: 'Resolve the contested mechanism.',
        successCriteria: 'Evidence table\nReproducible analysis',
        constraints: 'Use only open-access sources.'
      })

      await service.runNow({ id: task.id })
      expect(executor.startRun).toHaveBeenCalledWith(
        expect.objectContaining({
          goal: {
            objective: 'Resolve the contested mechanism.',
            successCriteria: 'Evidence table\nReproducible analysis',
            constraints: 'Use only open-access sources.'
          }
        })
      )
    } finally {
      await service.dispose()
    }
  })

  it('resolves the active goal from the creating Session', async () => {
    const goal: SessionGoalContext = { objective: 'Compare the two cohorts.' }
    const resolveSessionGoal = vi.fn(async () => goal)
    const { service, executor } = createHarness(undefined, { resolveSessionGoal })
    try {
      await service.initialize(executor)
      await expect(service.resolveGoal('project-1', 'session-1')).resolves.toEqual(goal)
      expect(resolveSessionGoal).toHaveBeenCalledWith('project-1', 'session-1')
    } finally {
      await service.dispose()
    }
  })

  it('honors cancellation requested before startRun returns a real run id', async () => {
    const { service, executor } = createHarness()
    const started = createDeferred<TaskRun>()
    const cancelled = createDeferred<TaskRun>()
    executor.startRun.mockReturnValueOnce(started.promise)
    executor.waitForRun.mockReturnValueOnce(cancelled.promise)
    try {
      await service.initialize(executor)
      const task = (await service.create(createRequest())).tasks[0]

      await service.runNow({ id: task.id })
      await service.cancelRun({ id: task.id })
      expect(executor.cancelRun).not.toHaveBeenCalled()

      started.resolve(run({ status: 'running', completedAt: undefined }))
      await vi.waitFor(() => expect(executor.cancelRun).toHaveBeenCalledWith('run-1'))

      cancelled.resolve(run({ status: 'cancelled', cancelledAt: 3 }))
      await vi.waitFor(async () =>
        expect((await service.snapshot()).tasks[0].lastStatus).toBe('cancelled')
      )
    } finally {
      await service.dispose()
    }
  })

  it('marks an interrupted run as failed after an application restart', async () => {
    const { service, executor, repository } = createHarness()
    repository.tasks = [
      {
        ...createRequest(),
        id: 'task-running',
        createdAt: 1,
        updatedAt: 2,
        lastRunAt: 2,
        lastStatus: 'running',
        lastRunId: 'run-interrupted',
        lastSessionId: 'session-interrupted',
        recentRuns: []
      }
    ]
    try {
      await service.initialize(executor)
      const snapshot = await service.snapshot()
      expect(snapshot.tasks[0]).toMatchObject({
        lastStatus: 'failed',
        lastFailureCode: 'app-closed',
        lastError: 'Soma closed before this run finished.'
      })
      expect(repository.tasks[0].lastStatus).toBe('failed')
    } finally {
      await service.dispose()
    }
  })

  it('catches up a missed scheduled run after startup', async () => {
    vi.useFakeTimers()
    const now = new Date(2026, 0, 5, 10, 0).getTime()
    const { service, executor, repository } = createHarness(now)
    repository.tasks = [
      {
        ...createRequest(),
        id: 'task-missed',
        createdAt: 1,
        updatedAt: 2,
        recentRuns: [],

        nextRunAt: new Date(2026, 0, 5, 9, 0).getTime()
      }
    ]
    try {
      await service.initialize(executor)
      await vi.advanceTimersByTimeAsync(1_000)

      expect(executor.startRun).toHaveBeenCalledTimes(1)
      const caughtUp = (await service.snapshot()).tasks[0]
      expect(caughtUp.nextRunAt).toBe(new Date(2026, 0, 6, 9, 0).getTime())
      expect(caughtUp.recentRuns[0]).toMatchObject({
        scheduledAt: new Date(2026, 0, 5, 9, 0).getTime(),
        missed: true
      })
    } finally {
      await service.dispose()
      vi.useRealTimers()
    }
  })

  it('starts every task that is due without waiting for a long-running peer', async () => {
    vi.useFakeTimers()
    const now = new Date(2026, 0, 5, 10, 0).getTime()
    const { service, executor, repository } = createHarness(now)
    const firstRun = createDeferred<TaskRun>()
    let started = 0
    executor.startRun.mockImplementation(async () => {
      started += 1
      return run({ id: `run-${started}`, status: 'running', completedAt: undefined })
    })
    executor.waitForRun.mockImplementation((runId: string) =>
      runId === 'run-1' ? firstRun.promise : Promise.resolve(run({ id: runId }))
    )
    repository.tasks = ['task-a', 'task-b'].map((id) => ({
      ...createRequest(),
      id,
      createdAt: 1,
      updatedAt: 2,
      recentRuns: [],

      nextRunAt: new Date(2026, 0, 5, 9, 0).getTime()
    }))
    try {
      await service.initialize(executor)
      await vi.advanceTimersByTimeAsync(1_000)

      expect(executor.startRun).toHaveBeenCalledTimes(2)
      const snapshot = await service.snapshot()
      expect(snapshot.tasks.map((task) => task.lastStatus)).toEqual(['running', 'completed'])
    } finally {
      firstRun.resolve(run())
      await service.dispose()
      vi.useRealTimers()
    }
  })
  it('stores cron schedules in the selected IANA time zone', async () => {
    const { service, executor } = createHarness(Date.UTC(2026, 0, 5, 1, 7))

    try {
      await service.initialize(executor)
      const created = await service.create(
        createRequest({
          cadence: 'cron',
          timeOfDay: undefined,
          cronExpression: '*/15 * * * *',
          timeZone: 'Asia/Shanghai'
        })
      )
      const task = created.tasks[0]

      expect(task.cronExpression).toBe('*/15 * * * *')
      expect(task.timeZone).toBe('Asia/Shanghai')
      expect(task.nextRunAt).toBe(Date.UTC(2026, 0, 5, 1, 15))
    } finally {
      await service.dispose()
    }
  })
  it('retries a failed auto-retry task once after one minute', async () => {
    const { service, executor } = createHarness(new Date(2026, 0, 5, 8, 0).getTime())
    executor.waitForRun.mockResolvedValue(
      run({ status: 'failed', completedAt: 2, error: 'temporary failure' })
    )

    try {
      await service.initialize(executor)
      const created = await service.create(createRequest({ autoRetry: true }))
      const task = created.tasks[0]
      await service.runNow({ id: task.id })

      await vi.waitFor(async () => {
        const snapshot = await service.snapshot()
        expect(snapshot.tasks[0].consecutiveFailures).toBe(1)
        expect(snapshot.tasks[0].nextRunAt).toBe(new Date(2026, 0, 5, 8, 0).getTime() + 60_000)
        expect(snapshot.tasks[0].recentRuns[0].retryScheduled).toBe(true)
      })

      await service.runNow({ id: task.id })
      await vi.waitFor(async () => {
        const snapshot = await service.snapshot()
        expect(snapshot.tasks[0].consecutiveFailures).toBe(2)
        expect(snapshot.tasks[0].recentRuns[0].retryScheduled).toBeUndefined()
        expect(snapshot.tasks[0].nextRunAt).toBe(new Date(2026, 0, 5, 9, 0).getTime())
      })
    } finally {
      await service.dispose()
    }
  })

  it('surfaces a run that waits for user action as blocked without failing or retrying', async () => {
    const onRunFailed = vi.fn()
    const { service, executor } = createHarness(new Date(2026, 0, 5, 8, 0).getTime(), {
      onRunFailed
    })
    executor.waitForRun.mockResolvedValue(
      run({
        status: 'blocked',
        blockedReason: 'waiting-for-user',
        completedAt: 2
      })
    )

    try {
      await service.initialize(executor)
      const task = (
        await service.create(createRequest({ autoRetry: true, permissionMode: 'confirm' }))
      ).tasks[0]
      await service.runNow({ id: task.id })

      await vi.waitFor(async () => {
        const snapshot = await service.snapshot()
        expect(snapshot.tasks[0]).toMatchObject({
          lastStatus: 'blocked',
          consecutiveFailures: 0,
          nextRunAt: new Date(2026, 0, 5, 9, 0).getTime()
        })
        expect(snapshot.tasks[0].lastError).toBeUndefined()
        expect(snapshot.tasks[0].recentRuns[0]).toMatchObject({
          status: 'blocked',
          blockedReason: 'waiting-for-user',
          completedAt: 2
        })
        expect(snapshot.tasks[0].recentRuns[0].retryScheduled).toBeUndefined()
      })
      expect(onRunFailed).not.toHaveBeenCalled()
    } finally {
      await service.dispose()
    }
  })
  it.each([
    ['full', 'full', 'none'],
    ['confirm', 'ask', undefined],
    ['readonly', 'ask', 'none']
  ] as const)(
    'maps %s permission mode to the ACP execution contract',
    async (permissionMode, permissionProfile, permissionPrompts) => {
      const { service, executor } = createHarness()
      try {
        await service.initialize(executor)
        const task = (await service.create(createRequest({ permissionMode }))).tasks[0]
        await service.runNow({ id: task.id })
        await vi.waitFor(() => expect(executor.startRun).toHaveBeenCalledOnce())
        const request = executor.startRun.mock.calls[0][0]
        expect(request.permissionProfile).toBe(permissionProfile)
        expect(request.permissionPrompts).toBe(permissionPrompts)
      } finally {
        await service.dispose()
      }
    }
  )

  it('notifies only after the final failed attempt', async () => {
    const onRunFailed = vi.fn()
    const { service, executor } = createHarness(undefined, { onRunFailed })
    executor.waitForRun.mockResolvedValue(
      run({ status: 'failed', completedAt: 2, error: 'temporary failure' })
    )
    try {
      await service.initialize(executor)
      const task = (await service.create(createRequest({ autoRetry: true }))).tasks[0]

      await service.runNow({ id: task.id })
      await vi.waitFor(async () => {
        expect((await service.snapshot()).tasks[0].consecutiveFailures).toBe(1)
      })
      expect(onRunFailed).not.toHaveBeenCalled()

      await service.runNow({ id: task.id })
      await vi.waitFor(() => expect(onRunFailed).toHaveBeenCalledOnce())
      expect(onRunFailed).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: task.id,
          taskName: 'Weekly evidence scan',
          projectId: 'project-1',
          error: 'temporary failure'
        })
      )
    } finally {
      await service.dispose()
    }
  })

  it('reports the run session for approval routing and settles it once', async () => {
    const onRunSession = vi.fn()
    const { service, executor } = createHarness(undefined, { onRunSession })
    try {
      await service.initialize(executor)
      const task = (await service.create(createRequest({ permissionMode: 'confirm' }))).tasks[0]

      await service.runNow({ id: task.id })
      await vi.waitFor(() =>
        expect(onRunSession).toHaveBeenCalledWith({
          phase: 'settled',
          sessionId: 'session-1',
          taskId: task.id,
          taskName: 'Weekly evidence scan'
        })
      )
      expect(onRunSession).toHaveBeenNthCalledWith(1, {
        phase: 'started',
        sessionId: 'session-1',
        taskId: task.id,
        taskName: 'Weekly evidence scan'
      })
      expect(onRunSession).toHaveBeenCalledTimes(2)
    } finally {
      await service.dispose()
    }
  })

  it('rejects a second run while the scheduled task is already active', async () => {
    const { service, executor } = createHarness()
    const pending = createDeferred<TaskRun>()
    executor.startRun.mockResolvedValue(run({ status: 'running', completedAt: undefined }))
    executor.waitForRun.mockReturnValue(pending.promise)
    try {
      await service.initialize(executor)
      const task = (await service.create(createRequest())).tasks[0]
      await service.runNow({ id: task.id })
      await expect(service.runNow({ id: task.id })).rejects.toMatchObject({
        code: 'run_in_progress'
      })
      expect(executor.startRun).toHaveBeenCalledOnce()
    } finally {
      pending.resolve(run())
      await service.dispose()
    }
  })

  it('switches a Notebook task to Chat, removes notebookScript, and reloads the persisted store', async () => {
    const configRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-tasks-'))
    const repository = new FileScheduledTaskRepository(configRoot)
    let currentNow = new Date(2026, 0, 5, 8, 0).getTime()
    const executor = {
      startRun: vi.fn(async () => run()),
      waitForRun: vi.fn(async () => run()),
      cancelRun: vi.fn(async () => run({ status: 'cancelled', cancelledAt: 2 }))
    }
    const service = new ScheduledTaskService(repository, {
      now: () => currentNow,
      createId: () => 'task-notebook'
    })
    let reloaded: ScheduledTaskService | undefined
    try {
      await service.initialize(executor)
      const notebook = (
        await service.create(
          createRequest({
            action: 'notebook_script',
            notebookScript: { language: 'python', code: 'print("notebook")' },
            permissionMode: 'full'
          })
        )
      ).tasks[0]
      expect(notebook.notebookScript).toBeDefined()

      currentNow += 60_000
      const updated = await service.update({
        ...createRequest({
          action: 'chat_prompt',
          name: 'Chat follow-up',
          permissionMode: 'readonly'
        }),
        id: notebook.id,
        expectedUpdatedAt: notebook.updatedAt
      })
      expect(updated.tasks[0]).toMatchObject({
        action: 'chat_prompt',
        name: 'Chat follow-up',
        permissionMode: 'readonly'
      })
      expect(updated.tasks[0]).not.toHaveProperty('notebookScript')

      await service.dispose()
      const stored = await repository.load()
      expect(stored).toHaveLength(1)
      expect(stored[0]).not.toHaveProperty('notebookScript')
      expect(scheduledTaskSchema.safeParse(stored[0]).success).toBe(true)

      reloaded = new ScheduledTaskService(new FileScheduledTaskRepository(configRoot), {
        now: () => currentNow + 60_000
      })
      await reloaded.initialize(executor)
      expect((await reloaded.snapshot()).tasks).toEqual(updated.tasks)
    } finally {
      await service.dispose()
      await reloaded?.dispose()
      await rm(configRoot, { recursive: true, force: true })
    }
  })

  it('keeps Notebook configuration on unrelated edits and accepts Chat to Notebook changes', async () => {
    const { service, executor, repository, setNow } = createHarness()
    try {
      await service.initialize(executor)
      const script = { language: 'r' as const, code: 'print("kept")' }
      const notebook = (
        await service.create(
          createRequest({
            action: 'notebook_script',
            notebookScript: script,
            permissionMode: 'full'
          })
        )
      ).tasks[0]

      setNow(new Date(2026, 0, 5, 8, 1).getTime())
      const renamed = await service.update({
        ...createRequest({ name: 'Renamed Notebook job' }),
        id: notebook.id,
        expectedUpdatedAt: notebook.updatedAt
      })
      expect(renamed.tasks[0]).toMatchObject({
        action: 'notebook_script',
        notebookScript: script,
        permissionMode: 'full',
        name: 'Renamed Notebook job'
      })
      expect(repository.tasks[0].notebookScript).toEqual(script)

      setNow(new Date(2026, 0, 5, 8, 2).getTime())
      const chat = (
        await service.create(createRequest({ name: 'Chat job', permissionMode: 'confirm' }))
      ).tasks.find((candidate) => candidate.id !== notebook.id)!
      const converted = await service.update({
        ...createRequest({
          action: 'notebook_script',
          name: 'Promoted Notebook job',
          permissionMode: 'full',
          notebookScript: { language: 'python', code: 'print("promoted")' }
        }),
        id: chat.id,
        expectedUpdatedAt: chat.updatedAt
      })
      const promoted = converted.tasks.find((candidate) => candidate.id === chat.id)!
      expect(promoted).toMatchObject({
        action: 'notebook_script',
        notebookScript: { language: 'python', code: 'print("promoted")' },
        permissionMode: 'full'
      })
      expect(
        scheduledTaskSchema.safeParse(
          repository.tasks.find((candidate) => candidate.id === chat.id)
        ).success
      ).toBe(true)
    } finally {
      await service.dispose()
    }
  })

  it.each([
    ['Notebook to Chat', { action: 'chat_prompt', permissionMode: 'confirm' }],
    [
      'Chat to Notebook',
      {
        action: 'notebook_script',
        permissionMode: 'full',
        notebookScript: { language: 'python', code: 'print("next")' }
      }
    ]
  ] as const)('rolls back %s when persistence fails', async (_label, change) => {
    const { service, executor, repository, setNow } = createHarness()
    let reloaded: ScheduledTaskService | undefined
    try {
      await service.initialize(executor)
      const created = (
        await service.create(
          createRequest(
            change.action === 'chat_prompt'
              ? {
                  action: 'notebook_script',
                  notebookScript: { language: 'python', code: 'print("old")' },
                  permissionMode: 'full'
                }
              : { name: 'Chat task', permissionMode: 'confirm' }
          )
        )
      ).tasks[0]
      setNow(new Date(2026, 0, 5, 8, 1).getTime())
      const before = await service.snapshot()
      const stored = structuredClone(repository.tasks)
      const replace = vi.spyOn(repository, 'replace').mockRejectedValueOnce(new Error('disk full'))

      await expect(
        service.update({
          ...createRequest({ ...change, name: 'Should not stick' }),
          id: created.id,
          expectedUpdatedAt: created.updatedAt
        })
      ).rejects.toThrow('disk full')
      replace.mockRestore()

      expect(await service.snapshot()).toEqual(before)
      expect(repository.tasks).toEqual(stored)
      await service.dispose()
      reloaded = new ScheduledTaskService(repository)
      await reloaded.initialize(executor)
      expect((await reloaded.snapshot()).tasks).toEqual(before.tasks)
    } finally {
      await service.dispose()
      await reloaded?.dispose()
    }
  })

  it('rejects invalid action updates without changing the task or persisted store', async () => {
    const { service, executor, repository, setNow } = createHarness()
    try {
      await service.initialize(executor)
      const notebook = (
        await service.create(
          createRequest({
            action: 'notebook_script',
            notebookScript: { language: 'python', code: 'print("old")' },
            permissionMode: 'full'
          })
        )
      ).tasks[0]
      setNow(new Date(2026, 0, 5, 8, 1).getTime())
      const before = await service.snapshot()
      const stored = structuredClone(repository.tasks)
      const invalidChanges = [
        { action: 'notebook_script', permissionMode: 'full' },
        {
          action: 'notebook_script',
          permissionMode: 'confirm',
          notebookScript: { language: 'python', code: 'print("next")' }
        },
        {
          action: 'chat_prompt',
          permissionMode: 'confirm',
          notebookScript: { language: 'python', code: 'print("leftover")' }
        }
      ]

      for (const change of invalidChanges) {
        await expect(
          service.update({
            ...createRequest(change),
            id: notebook.id,
            expectedUpdatedAt: notebook.updatedAt
          })
        ).rejects.toMatchObject({ code: 'invalid_request' })
        expect(await service.snapshot()).toEqual(before)
        expect(repository.tasks).toEqual(stored)
      }

      const updated = await service.update({
        ...createRequest({
          action: 'chat_prompt',
          permissionMode: 'confirm',
          name: 'Still editable'
        }),
        id: notebook.id,
        expectedUpdatedAt: notebook.updatedAt
      })
      expect(updated.tasks[0]).toMatchObject({
        action: 'chat_prompt',
        name: 'Still editable'
      })
      expect(updated.tasks[0]).not.toHaveProperty('notebookScript')
    } finally {
      await service.dispose()
    }
  })
})

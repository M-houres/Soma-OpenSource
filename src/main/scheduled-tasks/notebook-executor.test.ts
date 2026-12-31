import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createScheduledNotebookExecutor } from './notebook-executor'

const roots: string[] = []

const createService = () => ({
  executeBackground: vi.fn(async () => ({
    runId: 'notebook-run-1',
    sessionId: 'scheduled-task-task-1',
    projectId: 'project-1',
    status: 'queued' as const
  })),
  waitForBackgroundRun: vi.fn(async () => undefined),
  getBackgroundRun: vi.fn(async () => ({
    receipt: {},
    run: {
      runId: 'notebook-run-1',
      status: 'completed',
      endedAt: 123,
      outputs: [],
      text: { stdout: '', stderr: '', traceback: '', plain: [] }
    }
  })),
  cancelBackgroundRun: vi.fn(async () => undefined),
  getSessionReference: vi.fn(async (request) => ({
    projectId: request.projectId,
    sessionId: request.sessionId,
    workspaceCwd: request.workspaceCwd,
    notebookSessionRoot: join(request.workspaceCwd, 'notebook'),
    dataRoot: join(request.workspaceCwd, 'data'),
    runtimeRoot: join(request.workspaceCwd, 'runtime'),
    runJsonPath: join(request.workspaceCwd, 'notebook', 'run.json')
  }))
})

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

describe('scheduled Notebook executor', () => {
  it('creates an isolated workspace and submits a durable Notebook background run', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-notebook-'))
    roots.push(dataRoot)
    const service = createService()
    const executor = createScheduledNotebookExecutor(service as never, dataRoot)

    const handle = await executor.startNotebookRun({
      taskId: 'task-1',
      projectId: 'project-1',
      language: 'python',
      code: 'print(1)',
      submissionIdentity: 'scheduled-task:task-1:invocation-1'
    })

    const workspaceCwd = join(dataRoot, 'scheduled-tasks', 'task-1')
    await expect(stat(workspaceCwd)).resolves.toMatchObject({ isDirectory: expect.any(Function) })
    expect(handle).toEqual({
      runId: 'notebook-run-1',
      sessionId: 'scheduled-task-task-1',
      projectId: 'project-1',
      workspaceCwd
    })
    expect(service.executeBackground).toHaveBeenCalledWith({
      projectId: 'project-1',
      sessionId: 'scheduled-task-task-1',
      workspaceCwd,
      language: 'python',
      code: 'print(1)',
      background: true,
      executionInvocationId: 'scheduled-task:task-1:invocation-1'
    })
  })

  it('maps terminal Notebook failures to a persisted diagnostic', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-notebook-'))
    roots.push(dataRoot)
    const service = createService()
    service.getBackgroundRun.mockResolvedValue({
      receipt: {},
      run: {
        runId: 'notebook-run-1',
        status: 'failed',
        endedAt: 321,
        outputs: [{ type: 'error', message: 'NameError: missing', traceback: 'trace' }],
        text: { stdout: '', stderr: 'stderr detail', traceback: '', plain: [] }
      }
    } as never)
    const executor = createScheduledNotebookExecutor(service as never, dataRoot)

    await expect(
      executor.waitForNotebookRun({
        runId: 'notebook-run-1',
        sessionId: 'scheduled-task-task-1',
        projectId: 'project-1',
        workspaceCwd: join(dataRoot, 'scheduled-tasks', 'task-1')
      })
    ).resolves.toEqual({
      status: 'failed',
      completedAt: 321,
      error: 'NameError: missing',
      summary: 'stderr detail',
      logEvidence: {
        capturedAt: 321,
        stderr: 'stderr detail',
        truncated: false
      }
    })
  })

  it('persists a bounded summary, output files, and native Artifact references', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-notebook-'))
    roots.push(dataRoot)
    const service = createService()
    service.getBackgroundRun.mockResolvedValue({
      receipt: {},
      run: {
        runId: 'notebook-run-1',
        status: 'completed',
        endedAt: 456,
        outputs: [],
        text: { stdout: 'done', stderr: '', traceback: '', plain: ['line 1', 'line 2'] },
        workingFiles: [
          {
            path: '/workspace/data/out.csv',
            relativePath: 'data/out.csv',
            kind: 'other',
            size: 5,
            checksum: 'abc123',
            createdByRunId: 'notebook-run-1'
          },
          {
            path: '/workspace/old.txt',
            relativePath: 'old.txt',
            kind: 'other',
            createdByRunId: 'earlier-run'
          }
        ],
        artifacts: [
          {
            id: 'legacy-artifact',
            artifactId: 'artifact-1',
            versionId: 'version-1',
            projectId: 'project-1',
            sessionId: 'scheduled-task-task-1',
            runId: 'notebook-run-1',
            name: 'out.csv',
            path: '/workspace/data/out.csv',
            fileUrl: 'file:///workspace/data/out.csv',
            mimeType: 'text/csv',
            size: 5,
            mtimeMs: 456,
            checksum: 'abc123'
          }
        ]
      }
    } as never)
    const executor = createScheduledNotebookExecutor(service as never, dataRoot)

    await expect(
      executor.waitForNotebookRun({
        runId: 'notebook-run-1',
        sessionId: 'scheduled-task-task-1',
        projectId: 'project-1',
        workspaceCwd: join(dataRoot, 'scheduled-tasks', 'task-1')
      })
    ).resolves.toEqual({
      status: 'completed',
      completedAt: 456,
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
          mimeType: 'text/csv',
          size: 5,
          checksum: 'abc123'
        }
      ],
      logEvidence: {
        capturedAt: 456,
        stdout: 'done',
        truncated: false
      }
    })
  })

  it('redacts secrets and bounds persisted terminal log evidence', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-notebook-'))
    roots.push(dataRoot)
    const service = createService()
    service.getBackgroundRun.mockResolvedValue({
      receipt: {},
      run: {
        runId: 'notebook-run-1',
        status: 'failed',
        endedAt: 789,
        outputs: [{ type: 'error', message: 'api_key="private-secret"' }],
        text: {
          stdout: `api_key="private-secret"\n${'x'.repeat(30_000)}`,
          stderr: 'password="another-secret"',
          traceback: 'Traceback (most recent call last):\nValueError',
          plain: ['api_key="private-secret"']
        }
      }
    } as never)
    const executor = createScheduledNotebookExecutor(service as never, dataRoot)
    const result = await executor.waitForNotebookRun({
      runId: 'notebook-run-1',
      sessionId: 'scheduled-task-task-1',
      projectId: 'project-1',
      workspaceCwd: join(dataRoot, 'scheduled-tasks', 'task-1')
    })
    expect(result.logEvidence).toMatchObject({
      capturedAt: 789,
      truncated: true
    })
    expect(result.logEvidence?.stdout).toHaveLength(12_000)
    expect(result.logEvidence?.traceback).toContain('Traceback')
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('private-secret')
    expect(serialized).not.toContain('another-secret')
    expect(serialized).toContain('[redacted]')
  })

  it('reconciles a still-live background run into a resumable handle', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-notebook-'))
    roots.push(dataRoot)
    const service = createService()
    service.getBackgroundRun.mockResolvedValue({
      receipt: {},
      run: {
        runId: 'notebook-run-1',
        status: 'running',
        outputs: [],
        text: { stdout: '', stderr: '', traceback: '', plain: [] },
        workingFiles: []
      }
    } as never)
    const executor = createScheduledNotebookExecutor(service as never, dataRoot)

    await expect(
      executor.reconcileNotebookRun({
        taskId: 'task-1',
        projectId: 'project-1',
        runId: 'notebook-run-1',
        sessionId: 'scheduled-task-task-1'
      })
    ).resolves.toEqual({
      status: 'running',
      resumeHandle: {
        runId: 'notebook-run-1',
        sessionId: 'scheduled-task-task-1',
        projectId: 'project-1',
        workspaceCwd: join(dataRoot, 'scheduled-tasks', 'task-1')
      }
    })
  })

  it('cancels the exact durable Notebook run and session', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-notebook-'))
    roots.push(dataRoot)
    const service = createService()
    const executor = createScheduledNotebookExecutor(service as never, dataRoot)
    const handle = {
      runId: 'notebook-run-1',
      sessionId: 'scheduled-task-task-1',
      projectId: 'project-1',
      workspaceCwd: join(dataRoot, 'scheduled-tasks', 'task-1')
    }

    await executor.cancelNotebookRun(handle)
    expect(service.cancelBackgroundRun).toHaveBeenCalledWith({
      projectId: 'project-1',
      sessionId: 'scheduled-task-task-1',
      workspaceCwd: handle.workspaceCwd,
      runId: 'notebook-run-1'
    })
  })

  it('resolves the persisted synthetic Notebook session without starting a kernel', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-scheduled-notebook-'))
    roots.push(dataRoot)
    const service = createService()
    const executor = createScheduledNotebookExecutor(service as never, dataRoot)

    await expect(
      executor.getNotebookReference({
        taskId: 'task-1',
        projectId: 'project-1',
        sessionId: 'scheduled-task-task-1'
      })
    ).resolves.toMatchObject({
      projectId: 'project-1',
      sessionId: 'scheduled-task-task-1',
      workspaceCwd: join(dataRoot, 'scheduled-tasks', 'task-1')
    })
    expect(service.getSessionReference).toHaveBeenCalledWith({
      projectId: 'project-1',
      sessionId: 'scheduled-task-task-1',
      workspaceCwd: join(dataRoot, 'scheduled-tasks', 'task-1')
    })
    expect(service.executeBackground).not.toHaveBeenCalled()
  })
})

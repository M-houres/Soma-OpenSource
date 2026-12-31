import { mkdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { redactSensitiveText } from '@aipoch/diagnostics'

import {
  SCHEDULED_TASK_LOG_EVIDENCE_FIELD_MAX_CHARS,
  SCHEDULED_TASK_LOG_EVIDENCE_MAX_CHARS,
  SCHEDULED_TASK_NOTEBOOK_SESSION_PREFIX
} from '../../shared/scheduled-tasks'
import type {
  ScheduledTaskArtifactReference,
  ScheduledTaskLogEvidence,
  ScheduledTaskNotebookReference,
  ScheduledTaskOutputFile
} from '../../shared/scheduled-tasks'
import type { NotebookRuntimeService } from '../notebook/runtime-service'
import type {
  ScheduledNotebookRunHandle,
  ScheduledNotebookRunResult,
  ScheduledTaskRunExecutor
} from './service'

type NotebookExecutorService = Pick<
  NotebookRuntimeService,
  | 'executeBackground'
  | 'waitForBackgroundRun'
  | 'getBackgroundRun'
  | 'cancelBackgroundRun'
  | 'getSessionReference'
>

const failureDetail = (
  run: Awaited<ReturnType<NotebookRuntimeService['getBackgroundRun']>>['run']
): string => {
  const errorOutput = run.outputs.find((output) => output.type === 'error')
  const detail =
    (errorOutput?.type === 'error' ? errorOutput.message || errorOutput.traceback : undefined) ||
    run.text.traceback.trim() ||
    run.text.stderr.trim() ||
    `Notebook run ${run.status}.`
  return redactSensitiveText(detail).slice(0, 12_000)
}

const runSummary = (
  run: Awaited<ReturnType<NotebookRuntimeService['getBackgroundRun']>>['run']
): string | undefined => {
  const text =
    (run.text.plain ?? []).join('\n').trim() ||
    (run.text.stdout ?? '').trim() ||
    (run.text.stderr ?? '').trim() ||
    (run.text.traceback ?? '').trim()
  return text ? redactSensitiveText(text).slice(0, 4_000) : undefined
}

const runOutputFiles = (
  run: Awaited<ReturnType<NotebookRuntimeService['getBackgroundRun']>>['run']
): ScheduledTaskOutputFile[] | undefined => {
  const files = (run.workingFiles ?? [])
    .filter(
      (file) =>
        file.createdByRunId === run.runId || file.change === 'created' || file.change === 'modified'
    )
    .slice(0, 50)
    .map((file): ScheduledTaskOutputFile => ({
      name: basename(file.relativePath),
      relativePath: file.relativePath,
      ...(file.size !== undefined ? { size: file.size } : {}),
      ...(file.checksum ? { checksum: file.checksum } : {})
    }))
  return files.length ? files : undefined
}

const runArtifacts = (
  run: Awaited<ReturnType<NotebookRuntimeService['getBackgroundRun']>>['run']
): ScheduledTaskArtifactReference[] | undefined => {
  const artifacts = (run.artifacts ?? [])
    .slice(0, 50)
    .map((artifact): ScheduledTaskArtifactReference => ({
      artifactId: artifact.artifactId ?? artifact.id,
      ...(artifact.versionId ? { versionId: artifact.versionId } : {}),
      name: artifact.name,
      ...(artifact.mimeType ? { mimeType: artifact.mimeType } : {}),
      ...(artifact.size !== undefined ? { size: artifact.size } : {}),
      ...(artifact.checksum ? { checksum: artifact.checksum } : {})
    }))
  return artifacts.length ? artifacts : undefined
}

const runLogEvidence = (
  run: Awaited<ReturnType<NotebookRuntimeService['getBackgroundRun']>>['run']
): ScheduledTaskLogEvidence | undefined => {
  if (run.status === 'queued' || run.status === 'running') return undefined
  let remaining = SCHEDULED_TASK_LOG_EVIDENCE_MAX_CHARS
  let truncated = false
  const capture = (value: string | undefined): string | undefined => {
    const trimmed = value?.trim()
    if (!trimmed) return undefined
    const redacted = redactSensitiveText(trimmed)
    const limit = Math.min(SCHEDULED_TASK_LOG_EVIDENCE_FIELD_MAX_CHARS, remaining)
    if (limit <= 0) {
      truncated = true
      return undefined
    }
    if (redacted.length > limit) {
      truncated = true
      const output = redacted.slice(0, limit)
      remaining -= output.length
      return output
    }
    remaining -= redacted.length
    return redacted
  }
  const stdout = capture(run.text?.stdout)
  const stderr = capture(run.text?.stderr)
  const traceback = capture(run.text?.traceback)
  if (!stdout && !stderr && !traceback) return undefined
  return {
    capturedAt: run.endedAt ?? Date.now(),
    ...(stdout ? { stdout } : {}),
    ...(stderr ? { stderr } : {}),
    ...(traceback ? { traceback } : {}),
    truncated
  }
}

const toRunResult = (
  run: Awaited<ReturnType<NotebookRuntimeService['getBackgroundRun']>>['run'],
  resumeHandle?: ScheduledNotebookRunHandle
): ScheduledNotebookRunResult => {
  const completedAt = run.endedAt ? { completedAt: run.endedAt } : {}
  const summary = runSummary(run)
  const outputFiles = runOutputFiles(run)
  const artifacts = runArtifacts(run)
  const logEvidence = runLogEvidence(run)
  const details = {
    ...(summary ? { summary } : {}),
    ...(outputFiles ? { outputFiles } : {}),
    ...(artifacts ? { artifacts } : {}),
    ...(logEvidence ? { logEvidence } : {})
  }
  if (run.status === 'queued' || run.status === 'running') {
    if (!resumeHandle) {
      return { status: 'running', ...completedAt, ...details }
    }
    return { status: 'running', resumeHandle, ...details }
  }
  if (run.status === 'completed') return { status: 'completed', ...completedAt, ...details }
  if (run.status === 'cancelled') return { status: 'cancelled', ...completedAt, ...details }
  return {
    status: 'failed',
    error: failureDetail(run),
    ...completedAt,
    ...details
  }
}

export const createScheduledNotebookExecutor = (
  service: NotebookExecutorService,
  dataRoot: string
): Readonly<
  Pick<
    Required<ScheduledTaskRunExecutor>,
    | 'startNotebookRun'
    | 'waitForNotebookRun'
    | 'cancelNotebookRun'
    | 'reconcileNotebookRun'
    | 'getNotebookReference'
  >
> => ({
  startNotebookRun: async (request) => {
    const sessionId = `${SCHEDULED_TASK_NOTEBOOK_SESSION_PREFIX}${request.taskId}`
    const workspaceCwd = join(dataRoot, 'scheduled-tasks', request.taskId)
    await mkdir(workspaceCwd, { recursive: true })
    const receipt = await service.executeBackground({
      projectId: request.projectId,
      sessionId,
      workspaceCwd,
      language: request.language,
      code: request.code,
      background: true,
      executionInvocationId: request.submissionIdentity
    })
    return {
      runId: receipt.runId,
      sessionId: receipt.sessionId,
      projectId: receipt.projectId,
      workspaceCwd
    } satisfies ScheduledNotebookRunHandle
  },
  waitForNotebookRun: async (handle): Promise<ScheduledNotebookRunResult> => {
    await service.waitForBackgroundRun(handle.runId)
    const result = await service.getBackgroundRun({
      projectId: handle.projectId,
      sessionId: handle.sessionId,
      workspaceCwd: handle.workspaceCwd,
      runId: handle.runId
    })
    const run = result.run
    return toRunResult(run)
  },
  reconcileNotebookRun: async (request) => {
    const workspaceCwd = join(dataRoot, 'scheduled-tasks', request.taskId)
    const handle = {
      runId: request.runId,
      sessionId: request.sessionId,
      projectId: request.projectId,
      workspaceCwd
    } satisfies ScheduledNotebookRunHandle
    const result = await service.getBackgroundRun({
      projectId: handle.projectId,
      sessionId: handle.sessionId,
      workspaceCwd: handle.workspaceCwd,
      runId: handle.runId
    })
    return toRunResult(result.run, handle)
  },
  cancelNotebookRun: async (handle) => {
    await service.cancelBackgroundRun({
      projectId: handle.projectId,
      sessionId: handle.sessionId,
      workspaceCwd: handle.workspaceCwd,
      runId: handle.runId
    })
  },
  getNotebookReference: async (request): Promise<ScheduledTaskNotebookReference | null> => {
    const workspaceCwd = join(dataRoot, 'scheduled-tasks', request.taskId)
    return service.getSessionReference({
      projectId: request.projectId,
      sessionId: request.sessionId,
      workspaceCwd
    })
  }
})

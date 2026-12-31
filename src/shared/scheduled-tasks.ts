import { z } from 'zod'

import { defineApplicationCommandContract, validationCodec } from './application-command-contract'
import { isValidCronExpression } from './cron-expression'
import { isValidTimeZone } from './schedule-time'
import { sessionGoalContextSchema, type SessionGoalContext } from './session-goal'

export const SCHEDULED_TASK_NAME_MAX_LENGTH = 80
export const SCHEDULED_TASK_PROMPT_MAX_LENGTH = 20_000
export const SCHEDULED_TASK_CADENCES = ['once', 'daily', 'weekdays', 'weekly', 'cron'] as const
export const SCHEDULED_TASK_PERMISSION_MODES = ['full', 'confirm', 'readonly'] as const
export const SCHEDULED_TASK_STATUSES = [
  'running',
  'completed',
  'blocked',
  'failed',
  'cancelled'
] as const
export const SCHEDULED_TASK_BLOCKED_REASONS = [
  'waiting-for-user',
  'waiting-permission',
  'waiting-plan-approval'
] as const
export const SCHEDULED_TASK_ACTIONS = ['chat_prompt', 'notebook_script'] as const
export const SCHEDULED_TASK_NOTEBOOK_LANGUAGES = ['python', 'r'] as const
export const SCHEDULED_TASK_NOTEBOOK_SESSION_PREFIX = 'scheduled-task-'
export const SCHEDULED_TASK_LOG_EVIDENCE_FIELD_MAX_CHARS = 12_000
export const SCHEDULED_TASK_LOG_EVIDENCE_MAX_CHARS = 24_000

export const scheduledTaskCadenceSchema = z.enum(SCHEDULED_TASK_CADENCES)
export const scheduledTaskPermissionModeSchema = z.enum(SCHEDULED_TASK_PERMISSION_MODES)
export const scheduledTaskStatusSchema = z.enum(SCHEDULED_TASK_STATUSES)
export const scheduledTaskBlockedReasonSchema = z.enum(SCHEDULED_TASK_BLOCKED_REASONS)
export const scheduledTaskActionSchema = z.enum(SCHEDULED_TASK_ACTIONS)
export const scheduledTaskNotebookLanguageSchema = z.enum(SCHEDULED_TASK_NOTEBOOK_LANGUAGES)
export const scheduledTaskTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u)
export const scheduledTaskNotebookScriptSchema = z
  .object({
    language: scheduledTaskNotebookLanguageSchema,
    code: z.string().trim().min(1).max(200_000)
  })
  .strict()

const timestampSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const scheduledTaskOutputFileSchema = z
  .object({
    name: z.string().min(1).max(512),
    relativePath: z.string().min(1).max(2048),
    size: z.number().int().nonnegative().optional(),
    checksum: z.string().min(1).max(256).optional()
  })
  .strict()

const scheduledTaskArtifactReferenceSchema = z
  .object({
    artifactId: z.string().min(1),
    versionId: z.string().min(1).optional(),
    name: z.string().min(1).max(512),
    mimeType: z.string().min(1).max(256).optional(),
    size: z.number().int().nonnegative().optional(),
    checksum: z.string().min(1).max(256).optional()
  })
  .strict()

export const scheduledTaskLogEvidenceSchema = z
  .object({
    capturedAt: timestampSchema,
    stdout: z.string().max(SCHEDULED_TASK_LOG_EVIDENCE_FIELD_MAX_CHARS).optional(),
    stderr: z.string().max(SCHEDULED_TASK_LOG_EVIDENCE_FIELD_MAX_CHARS).optional(),
    traceback: z.string().max(SCHEDULED_TASK_LOG_EVIDENCE_FIELD_MAX_CHARS).optional(),
    truncated: z.boolean()
  })
  .strict()

export const scheduledTaskRunRecordSchema = z
  .object({
    runId: z.string().min(1).optional(),
    action: scheduledTaskActionSchema.optional(),
    status: scheduledTaskStatusSchema,
    startedAt: timestampSchema,
    // The slot this run belongs to. Present when the scheduler, rather than a manual run, started it.
    scheduledAt: timestampSchema.optional(),
    // True when Soma was closed (or suspended) across the slot and ran it late after launch.
    missed: z.boolean().optional(),
    completedAt: timestampSchema.optional(),
    sessionId: z.string().min(1).optional(),
    summary: z.string().max(4_000).optional(),
    outputFiles: z.array(scheduledTaskOutputFileSchema).max(50).optional(),
    artifacts: z.array(scheduledTaskArtifactReferenceSchema).max(50).optional(),
    logEvidence: scheduledTaskLogEvidenceSchema.optional(),
    error: z.string().optional(),
    blockedReason: scheduledTaskBlockedReasonSchema.optional(),
    retryScheduled: z.boolean().optional()
  })
  .strict()

const scheduledTaskFieldsSchema = z.object({
  action: scheduledTaskActionSchema.optional(),
  notebookScript: scheduledTaskNotebookScriptSchema.optional(),
  name: z.string().trim().min(1).max(SCHEDULED_TASK_NAME_MAX_LENGTH),
  prompt: z.string().trim().min(1).max(SCHEDULED_TASK_PROMPT_MAX_LENGTH),
  projectId: z.string().trim().min(1),
  cadence: scheduledTaskCadenceSchema,
  timeOfDay: scheduledTaskTimeSchema.optional(),
  weekday: z.number().int().min(0).max(6).optional(),
  cronExpression: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine(isValidCronExpression, 'Enter a valid five-field cron expression.')
    .optional(),
  timeZone: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine(isValidTimeZone, 'Enter a valid IANA time zone.')
    .optional(),
  runAt: timestampSchema.optional(),
  enabled: z.boolean().default(true),
  autoRetry: z.boolean().optional(),
  permissionMode: scheduledTaskPermissionModeSchema.optional()
})

const validateTaskAction = (
  value: {
    action?: (typeof SCHEDULED_TASK_ACTIONS)[number]
    notebookScript?: { language: 'python' | 'r'; code: string }
    permissionMode?: (typeof SCHEDULED_TASK_PERMISSION_MODES)[number]
  },
  context: z.RefinementCtx
): void => {
  if (value.action === 'notebook_script') {
    if (!value.notebookScript) {
      context.addIssue({
        code: 'custom',
        path: ['notebookScript'],
        message: 'A Notebook task needs a language and script.'
      })
    }
    if (value.permissionMode !== undefined && value.permissionMode !== 'full') {
      context.addIssue({
        code: 'custom',
        path: ['permissionMode'],
        message: 'Unattended Notebook scripts require Full access.'
      })
    }
  } else if (value.notebookScript !== undefined) {
    context.addIssue({
      code: 'custom',
      path: ['notebookScript'],
      message: 'Notebook scripts are only valid for Notebook script tasks.'
    })
  }
}

const validateCadence = (
  value: {
    cadence: (typeof SCHEDULED_TASK_CADENCES)[number]
    timeOfDay?: string
    runAt?: number
    weekday?: number
    cronExpression?: string
  },
  context: z.RefinementCtx
): void => {
  if (value.cadence === 'once') {
    if (value.runAt === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['runAt'],
        message: 'A one-time task needs a run date.'
      })
    }
    return
  }
  if (value.cadence === 'cron') {
    if (value.cronExpression === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['cronExpression'],
        message: 'A cron task needs an expression.'
      })
    }
    return
  }
  if (value.timeOfDay === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['timeOfDay'],
      message: 'A repeating task needs a time.'
    })
  }
  if (value.cadence === 'weekly' && value.weekday === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['weekday'],
      message: 'A weekly task needs a weekday.'
    })
  }
}

export const createScheduledTaskRequestSchema = scheduledTaskFieldsSchema
  .superRefine(validateCadence)
  .superRefine(validateTaskAction)

export const scheduledTaskSchema = scheduledTaskFieldsSchema
  .extend({
    id: z.string().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    nextRunAt: timestampSchema.optional(),
    lastRunAt: timestampSchema.optional(),
    lastCompletedAt: timestampSchema.optional(),
    lastRunId: z.string().min(1).optional(),
    lastSessionId: z.string().min(1).optional(),
    lastStatus: scheduledTaskStatusSchema.optional(),
    lastFailureCode: z.literal('app-closed').optional(),
    lastError: z.string().optional(),
    archivedAt: timestampSchema.optional(),
    autoRetry: z.boolean().default(false),
    consecutiveFailures: z.number().int().min(0).max(10).default(0),
    // Frozen from the creating Session. Later Session goal edits do not change this task.
    goal: sessionGoalContextSchema.optional(),
    recentRuns: z.array(scheduledTaskRunRecordSchema).max(20).default([])
  })
  .superRefine(validateTaskAction)
  .strict()

export type ScheduledTaskCadence = z.infer<typeof scheduledTaskCadenceSchema>
export type ScheduledTaskPermissionMode = z.infer<typeof scheduledTaskPermissionModeSchema>
export type ScheduledTaskStatus = z.infer<typeof scheduledTaskStatusSchema>
export type ScheduledTaskBlockedReason = z.infer<typeof scheduledTaskBlockedReasonSchema>
export type ScheduledTaskAction = z.infer<typeof scheduledTaskActionSchema>
export type ScheduledTaskNotebookLanguage = z.infer<typeof scheduledTaskNotebookLanguageSchema>
export type ScheduledTaskNotebookScript = z.infer<typeof scheduledTaskNotebookScriptSchema>
export type ScheduledTaskOutputFile = z.infer<typeof scheduledTaskOutputFileSchema>
export type ScheduledTaskArtifactReference = z.infer<typeof scheduledTaskArtifactReferenceSchema>
export type ScheduledTaskLogEvidence = z.infer<typeof scheduledTaskLogEvidenceSchema>
export type ScheduledTaskRunRecord = z.infer<typeof scheduledTaskRunRecordSchema>
export type CreateScheduledTaskRequest = z.infer<typeof createScheduledTaskRequestSchema>
export type ScheduledTask = z.infer<typeof scheduledTaskSchema>
export type ScheduledTaskGoal = SessionGoalContext

export const updateScheduledTaskRequestSchema = scheduledTaskFieldsSchema
  .extend({
    id: z.string().min(1),
    expectedUpdatedAt: timestampSchema,
    archivedAt: timestampSchema.optional()
  })
  .superRefine(validateCadence)
export type UpdateScheduledTaskRequest = z.infer<typeof updateScheduledTaskRequestSchema>

export const deleteScheduledTaskRequestSchema = z
  .object({ id: z.string().min(1), expectedUpdatedAt: timestampSchema })
  .strict()
export type DeleteScheduledTaskRequest = z.infer<typeof deleteScheduledTaskRequestSchema>

export const scheduledTaskActionRequestSchema = z.object({ id: z.string().min(1) }).strict()
export type ScheduledTaskActionRequest = z.infer<typeof scheduledTaskActionRequestSchema>

export const scheduledTaskNotebookReferenceRequestSchema = z
  .object({
    id: z.string().min(1),
    runId: z.string().min(1).optional()
  })
  .strict()
export type ScheduledTaskNotebookReferenceRequest = z.infer<
  typeof scheduledTaskNotebookReferenceRequestSchema
>

export const scheduledTaskNotebookReferenceSchema = z
  .object({
    projectId: z.string().min(1),
    sessionId: z.string().min(1),
    workspaceCwd: z.string().min(1),
    notebookSessionRoot: z.string().min(1),
    dataRoot: z.string().min(1),
    runtimeRoot: z.string().min(1),
    runJsonPath: z.string().min(1)
  })
  .strict()
export type ScheduledTaskNotebookReference = z.infer<typeof scheduledTaskNotebookReferenceSchema>

export const scheduledTaskSnapshotSchema = z
  .object({
    serverNow: timestampSchema,
    tasks: z.array(scheduledTaskSchema)
  })
  .strict()
export type ScheduledTaskSnapshot = z.infer<typeof scheduledTaskSnapshotSchema>

export const scheduledTaskApplicationCommandContracts = Object.freeze({
  list: defineApplicationCommandContract(
    validationCodec(z.tuple([])),
    validationCodec(scheduledTaskSnapshotSchema)
  ),
  create: defineApplicationCommandContract(
    validationCodec(z.tuple([createScheduledTaskRequestSchema])),
    validationCodec(scheduledTaskSnapshotSchema)
  ),
  update: defineApplicationCommandContract(
    validationCodec(z.tuple([updateScheduledTaskRequestSchema])),
    validationCodec(scheduledTaskSnapshotSchema)
  ),
  delete: defineApplicationCommandContract(
    validationCodec(z.tuple([deleteScheduledTaskRequestSchema])),
    validationCodec(scheduledTaskSnapshotSchema)
  ),
  runNow: defineApplicationCommandContract(
    validationCodec(z.tuple([scheduledTaskActionRequestSchema])),
    validationCodec(scheduledTaskSnapshotSchema)
  ),
  cancelRun: defineApplicationCommandContract(
    validationCodec(z.tuple([scheduledTaskActionRequestSchema])),
    validationCodec(scheduledTaskSnapshotSchema)
  ),
  getNotebookReference: defineApplicationCommandContract(
    validationCodec(z.tuple([scheduledTaskNotebookReferenceRequestSchema])),
    validationCodec(scheduledTaskNotebookReferenceSchema.nullable())
  )
})

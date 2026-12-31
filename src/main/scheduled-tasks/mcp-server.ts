import { McpServer as ModelContextProtocolServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { redactSensitiveText } from '@aipoch/diagnostics'
import { z } from 'zod'

import {
  createScheduledTaskRequestSchema,
  scheduledTaskActionSchema,
  scheduledTaskCadenceSchema,
  scheduledTaskNotebookScriptSchema,
  scheduledTaskPermissionModeSchema,
  scheduledTaskTimeSchema,
  type CreateScheduledTaskRequest,
  type ScheduledTask,
  type ScheduledTaskSnapshot
} from '../../shared/scheduled-tasks'
import { resolveSystemTimeZone } from '../../shared/schedule-time'
import type { SessionGoalContext } from '../../shared/session-goal'

const SCHEDULED_TASKS_MCP_SERVER_NAME = 'open-science-scheduled-tasks'
const CREATE_SCHEDULED_TASK_TOOL_NAME = 'create_scheduled_task'
const LIST_SCHEDULED_TASKS_TOOL_NAME = 'list_scheduled_tasks'

type ScheduledTaskMcpService = Readonly<{
  create: (
    request: CreateScheduledTaskRequest,
    options?: { goal?: SessionGoalContext }
  ) => Promise<ScheduledTaskSnapshot>
  snapshot: () => Promise<ScheduledTaskSnapshot>
  resolveGoal?: (projectId: string, sessionId: string) => Promise<SessionGoalContext | undefined>
}>

type ScheduledTaskMcpEnvironment = Readonly<{
  projectId: string
  service: ScheduledTaskMcpService
  // Present when the task is created from an existing Session. Manual page creation has none.
  sessionId?: string
}>

type ScheduledTaskToolResult = Readonly<{
  isError?: true
  structuredContent?: Readonly<Record<string, unknown>>
  content: Array<{ type: 'text'; text: string }>
}>

const runAtSchema = z
  .union([
    z.number().int().nonnegative(),
    z
      .string()
      .trim()
      .min(1)
      .regex(
        /(?:[zZ]|[+-]\d{2}:\d{2})$/u,
        'Use an ISO-8601 timestamp with an explicit offset or Z suffix.'
      )
  ])
  .describe(
    'Required only for cadence "once": an ISO-8601 timestamp with an explicit offset (for example 2026-11-05T09:00:00+08:00) or epoch milliseconds.'
  )

const createScheduledTaskToolSchema = z.strictObject({
  action: scheduledTaskActionSchema
    .optional()
    .describe(
      'What each run does: chat_prompt sends prompt to Soma Agent, notebook_script executes notebookScript through the local Notebook background runtime. Defaults to chat_prompt.'
    ),
  notebookScript: scheduledTaskNotebookScriptSchema
    .optional()
    .describe(
      'Required for action notebook_script. Runs Python or R unattended and therefore persistently defaults to permissionMode full.'
    ),
  name: z.string().trim().min(1).max(80).describe('A short user-facing task name.'),
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(20_000)
    .describe('The complete instruction to run at each occurrence.'),
  cadence: scheduledTaskCadenceSchema.describe(
    'Schedule type: once, daily, weekdays, weekly, or cron.'
  ),
  timeOfDay: scheduledTaskTimeSchema
    .optional()
    .describe('HH:mm in timeZone. Required for daily, weekdays, and weekly schedules.'),
  weekday: z
    .number()
    .int()
    .min(0)
    .max(6)
    .optional()
    .describe('Required for weekly schedules: 0=Sunday through 6=Saturday.'),
  cronExpression: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .describe('Required for cadence "cron": a standard five-field cron expression.'),
  timeZone: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe(
      'IANA time zone such as Asia/Shanghai. Recurring tasks default to the application system time zone.'
    ),
  runAt: runAtSchema.optional(),
  enabled: z
    .boolean()
    .optional()
    .describe('Defaults to true. A disabled task is saved without being scheduled.'),
  autoRetry: z
    .boolean()
    .optional()
    .describe('When true, one failed recurring run is retried automatically after one minute.'),
  permissionMode: scheduledTaskPermissionModeSchema
    .optional()
    .describe(
      'Execution permission: full runs without prompts, confirm waits for approvals, readonly allows reads but denies writes and commands. Defaults to confirm, or full for notebook_script.'
    )
})

const listScheduledTasksToolSchema = z.strictObject({
  includeArchived: z.boolean().optional().describe('Include archived tasks. Defaults to false.')
})

const taskSummary = (task: ScheduledTask): Readonly<Record<string, unknown>> => ({
  id: task.id,
  action: task.action ?? 'chat_prompt',
  ...(task.notebookScript ? { notebookScript: { language: task.notebookScript.language } } : {}),
  name: task.name,
  prompt: task.prompt,
  projectId: task.projectId,
  cadence: task.cadence,
  ...(task.timeOfDay ? { timeOfDay: task.timeOfDay } : {}),
  ...(task.weekday !== undefined ? { weekday: task.weekday } : {}),
  ...(task.cronExpression ? { cronExpression: task.cronExpression } : {}),
  ...(task.timeZone ? { timeZone: task.timeZone } : {}),
  ...(task.runAt !== undefined ? { runAt: task.runAt } : {}),
  enabled: task.enabled,
  permissionMode: task.permissionMode ?? 'confirm',
  autoRetry: task.autoRetry,
  consecutiveFailures: task.consecutiveFailures,
  ...(task.goal ? { goal: task.goal } : {}),
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
  ...(task.nextRunAt !== undefined ? { nextRunAt: task.nextRunAt } : {}),
  ...(task.lastRunAt !== undefined ? { lastRunAt: task.lastRunAt } : {}),
  ...(task.lastCompletedAt !== undefined ? { lastCompletedAt: task.lastCompletedAt } : {}),
  ...(task.lastStatus ? { lastStatus: task.lastStatus } : {}),
  ...(task.lastError ? { lastError: task.lastError } : {}),
  ...(task.archivedAt !== undefined ? { archivedAt: task.archivedAt } : {})
})

const toolResult = (value: unknown): ScheduledTaskToolResult => ({
  structuredContent: value as Readonly<Record<string, unknown>>,
  content: [{ type: 'text', text: JSON.stringify(value, null, 2) }]
})

const toolError = (message: string, code = 'invalid-request'): ScheduledTaskToolResult => {
  const safeMessage = redactSensitiveText(message)
  const value = { error: { code, message: safeMessage } }
  return {
    isError: true,
    structuredContent: value,
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }]
  }
}

const parseRunAt = (value: number | string | undefined): number | undefined => {
  if (value === undefined) return undefined
  if (typeof value === 'number') return value
  const parsed = Date.parse(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : Number.NaN
}

const projectTasks = (
  snapshot: ScheduledTaskSnapshot,
  projectId: string,
  includeArchived: boolean
): ScheduledTask[] =>
  snapshot.tasks.filter(
    (task) => task.projectId === projectId && (includeArchived || task.archivedAt === undefined)
  )

const createScheduledTasksMcpServer = (
  environment: ScheduledTaskMcpEnvironment
): ModelContextProtocolServer => {
  const server = new ModelContextProtocolServer({
    name: SCHEDULED_TASKS_MCP_SERVER_NAME,
    version: '1.0.0'
  })

  server.registerTool(
    CREATE_SCHEDULED_TASK_TOOL_NAME,
    {
      title: 'Create scheduled task',
      description:
        'Create one local scheduled task for the current project. Use only after the user explicitly asks to schedule this work. The task runs in Soma on this computer while the app is available; it is not a cloud job. Set permissionMode to full, confirm, or readonly; default to confirm. Choose full only for trusted unattended work after explicit confirmation. Notebook scripts run unattended through the Notebook background runtime and require action "notebook_script", language/code in notebookScript, and permissionMode "full". The current project is bound automatically and cannot be overridden. For recurring schedules, provide timeOfDay and timeZone. Use cadence "cron" with cronExpression for a five-field cron schedule. For a one-time task, use cadence "once" and provide runAt.',
      inputSchema: createScheduledTaskToolSchema
    },
    async (input) => {
      try {
        const runAt = parseRunAt(input.runAt)
        if (Number.isNaN(runAt)) {
          return toolError('runAt must contain a valid date and time.')
        }
        const parsed = createScheduledTaskRequestSchema.safeParse({
          ...input,
          projectId: environment.projectId,
          ...(input.action === 'notebook_script' && input.permissionMode === undefined
            ? { permissionMode: 'full' }
            : {}),
          ...(runAt !== undefined ? { runAt } : {})
        })
        if (!parsed.success) {
          const issue = parsed.error.issues[0]
          const path = issue?.path.join('.')
          const prefix = path ? path + ': ' : ''
          return toolError(issue ? prefix + issue.message : 'The scheduled task is invalid.')
        }

        const before = await environment.service.snapshot()
        const beforeIds = new Set(before.tasks.map((task) => task.id))
        const goal =
          environment.sessionId && environment.service.resolveGoal
            ? await environment.service.resolveGoal(environment.projectId, environment.sessionId)
            : undefined
        const after = goal
          ? await environment.service.create(parsed.data, { goal })
          : await environment.service.create(parsed.data)
        const created = after.tasks.find(
          (task) => task.projectId === environment.projectId && !beforeIds.has(task.id)
        )
        return toolResult({
          serverNow: after.serverNow,
          timeZone: parsed.data.timeZone ?? resolveSystemTimeZone(),
          ...(created ? { task: taskSummary(created) } : {}),
          tasks: projectTasks(after, environment.projectId, false).map(taskSummary)
        })
      } catch (error) {
        return toolError(
          error instanceof Error ? error.message : 'The scheduled task could not be created.',
          'service-error'
        )
      }
    }
  )

  server.registerTool(
    LIST_SCHEDULED_TASKS_TOOL_NAME,
    {
      title: 'List scheduled tasks',
      description:
        'List scheduled tasks for the current project with their recurrence, time zone, and next/last run state. Use this to verify a newly created task or answer questions about existing schedules.',
      inputSchema: listScheduledTasksToolSchema
    },
    async ({ includeArchived }) => {
      try {
        const snapshot = await environment.service.snapshot()
        return toolResult({
          serverNow: snapshot.serverNow,
          timeZone: resolveSystemTimeZone(),
          tasks: projectTasks(snapshot, environment.projectId, includeArchived === true).map(
            taskSummary
          )
        })
      } catch (error) {
        return toolError(
          error instanceof Error ? error.message : 'Scheduled tasks could not be listed.',
          'service-error'
        )
      }
    }
  )

  return server
}

export {
  CREATE_SCHEDULED_TASK_TOOL_NAME,
  LIST_SCHEDULED_TASKS_TOOL_NAME,
  SCHEDULED_TASKS_MCP_SERVER_NAME,
  createScheduledTaskToolSchema,
  createScheduledTasksMcpServer,
  listScheduledTasksToolSchema
}
export type { ScheduledTaskMcpEnvironment, ScheduledTaskMcpService }

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it, vi } from 'vitest'

import type { ScheduledTask } from '../../shared/scheduled-tasks'
import type { SessionGoalContext } from '../../shared/session-goal'
import { ScheduledTaskService } from './service'
import {
  CREATE_SCHEDULED_TASK_TOOL_NAME,
  LIST_SCHEDULED_TASKS_TOOL_NAME,
  SCHEDULED_TASKS_MCP_SERVER_NAME,
  createScheduledTaskToolSchema,
  createScheduledTasksMcpServer,
  type ScheduledTaskMcpService
} from './mcp-server'

const task = (overrides: Partial<ScheduledTask> = {}): ScheduledTask => ({
  id: 'task-1',
  name: 'Daily review',
  prompt: 'Review the current results.',
  projectId: 'project-1',
  cadence: 'daily',
  timeOfDay: '09:00',
  timeZone: 'Asia/Shanghai',
  enabled: true,
  autoRetry: false,
  consecutiveFailures: 0,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  recentRuns: [],
  ...overrides
})

const connect = async (
  service: ScheduledTaskMcpService,
  environment: { sessionId?: string } = {}
) => {
  const server = createScheduledTasksMcpServer({
    projectId: 'project-1',
    ...environment,
    service: service as never
  })
  const client = new Client({ name: 'scheduled-tasks-test', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return {
    client,
    close: async () => {
      await client.close()
      await server.close()
    }
  }
}

class MemoryScheduledTaskRepository {
  tasks: ScheduledTask[] = []

  async load(): Promise<ScheduledTask[]> {
    return structuredClone(this.tasks)
  }

  async replace(tasks: readonly ScheduledTask[]): Promise<void> {
    this.tasks = structuredClone([...tasks])
  }
}

describe('scheduled task MCP server', () => {
  it('registers only the project-bound create and list tools', async () => {
    const harness = await connect({ create: vi.fn(), snapshot: vi.fn() })
    try {
      const listed = await harness.client.listTools()
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        CREATE_SCHEDULED_TASK_TOOL_NAME,
        LIST_SCHEDULED_TASKS_TOOL_NAME
      ])
      expect(listed.tools.every((tool) => tool.description?.length)).toBe(true)
    } finally {
      await harness.close()
    }
  })

  it('creates through the canonical schema with the bound project id', async () => {
    const created = task({ id: 'task-created', autoRetry: true })
    const before = { serverNow: 1_700_000_000_000, tasks: [] }
    const after = { serverNow: 1_700_000_000_001, tasks: [created] }
    const create = vi.fn(async () => after)
    const snapshot = vi.fn(async () => before)
    const harness = await connect({ create, snapshot })
    try {
      const result = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'Weekly review',
          prompt: 'Review this week and summarize the result.',
          cadence: 'weekly',
          weekday: 1,
          timeOfDay: '09:00',
          timeZone: 'Asia/Shanghai',
          autoRetry: true
        }
      })

      expect(result).toMatchObject({
        structuredContent: {
          task: { id: 'task-created', projectId: 'project-1', autoRetry: true }
        }
      })
      expect(create).toHaveBeenCalledWith({
        name: 'Weekly review',
        prompt: 'Review this week and summarize the result.',
        projectId: 'project-1',
        cadence: 'weekly',
        weekday: 1,
        timeOfDay: '09:00',
        timeZone: 'Asia/Shanghai',
        enabled: true,
        autoRetry: true
      })
    } finally {
      await harness.close()
    }
  })

  it('creates a Full-access Notebook script task through the same tool', async () => {
    const created = task({
      id: 'task-notebook',
      action: 'notebook_script',
      notebookScript: { language: 'python', code: 'print(1)' },
      permissionMode: 'full'
    })
    const after = { serverNow: 1_700_000_000_001, tasks: [created] }
    const create = vi.fn(async () => after)
    const harness = await connect({
      create,
      snapshot: vi.fn(async () => ({ serverNow: 1, tasks: [] }))
    })
    try {
      const result = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          action: 'notebook_script',
          notebookScript: { language: 'python', code: 'print(1)' },
          name: 'Nightly notebook',
          prompt: 'Produce the nightly Notebook output.',
          cadence: 'daily',
          timeOfDay: '23:00',
          timeZone: 'Asia/Shanghai',
          permissionMode: 'full'
        }
      })

      expect(result).toMatchObject({
        structuredContent: {
          task: {
            id: 'task-notebook',
            action: 'notebook_script',
            notebookScript: { language: 'python' }
          }
        }
      })
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'notebook_script',
          notebookScript: { language: 'python', code: 'print(1)' },
          permissionMode: 'full'
        })
      )
    } finally {
      await harness.close()
    }
  })

  it('defaults a Notebook script task to Full access when permissionMode is omitted', async () => {
    const created = task({
      id: 'task-notebook-default',
      action: 'notebook_script',
      notebookScript: { language: 'r', code: 'print(1)' },
      permissionMode: 'full'
    })
    const after = { serverNow: 1_700_000_000_002, tasks: [created] }
    const create = vi.fn(async () => after)
    const harness = await connect({
      create,
      snapshot: vi.fn(async () => ({ serverNow: 1, tasks: [] }))
    })
    try {
      await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          action: 'notebook_script',
          notebookScript: { language: 'r', code: 'print(1)' },
          name: 'Default Full notebook',
          prompt: 'Run the Notebook script.',
          cadence: 'daily',
          timeOfDay: '23:00',
          timeZone: 'Asia/Shanghai'
        }
      })
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'notebook_script',
          permissionMode: 'full'
        })
      )
    } finally {
      await harness.close()
    }
  })

  it('rejects a caller-supplied project id instead of crossing projects', async () => {
    const create = vi.fn()
    const harness = await connect({
      create,
      snapshot: vi.fn(async () => ({ serverNow: 1_700_000_000_000, tasks: [] }))
    })
    try {
      const result = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'Wrong project review',
          prompt: 'This must not be created.',
          cadence: 'daily',
          timeOfDay: '09:00',
          projectId: 'project-2'
        }
      })

      expect(result).toMatchObject({ isError: true })
      expect(create).not.toHaveBeenCalled()
    } finally {
      await harness.close()
    }
  })

  it('passes the requested permission mode through to the service', async () => {
    const created = task({ id: 'task-readonly', permissionMode: 'readonly' })
    const create = vi.fn(async () => ({
      serverNow: 1_700_000_000_000,
      tasks: [created]
    }))
    const harness = await connect({
      create,
      snapshot: vi.fn(async () => ({ serverNow: 1_700_000_000_000, tasks: [] }))
    })
    try {
      const result = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'Read-only review',
          prompt: 'Summarize the latest results without changing files.',
          cadence: 'daily',
          timeOfDay: '09:00',
          permissionMode: 'readonly'
        }
      })

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: 'project-1', permissionMode: 'readonly' })
      )
      expect(result).toMatchObject({
        structuredContent: { task: { id: 'task-readonly', permissionMode: 'readonly' } }
      })
    } finally {
      await harness.close()
    }
  })

  it('inherits the active goal only when the task is created from a Session', async () => {
    const goal: SessionGoalContext = {
      objective: 'Validate the candidate pathway.',
      successCriteria: 'Independent replication is attached.'
    }
    const created = task({ id: 'task-goal', goal })
    const create = vi.fn(async () => ({
      serverNow: 1_700_000_000_000,
      tasks: [created]
    }))
    const resolveGoal = vi.fn(async () => goal)
    const harness = await connect(
      {
        create,
        snapshot: vi.fn(async () => ({ serverNow: 1_700_000_000_000, tasks: [] })),
        resolveGoal
      },
      { sessionId: 'session-1' }
    )
    try {
      const result = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'Pathway validation',
          prompt: 'Re-run the validation and attach the independent evidence.',
          cadence: 'daily',
          timeOfDay: '09:00'
        }
      })

      expect(resolveGoal).toHaveBeenCalledWith('project-1', 'session-1')
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'project-1' }), {
        goal
      })
      expect(result).toMatchObject({
        structuredContent: { task: { id: 'task-goal', goal } }
      })
    } finally {
      await harness.close()
    }
  })

  it('does not inherit a Session goal for page-created tasks', async () => {
    const create = vi.fn(async () => ({
      serverNow: 1_700_000_000_000,
      tasks: [task({ id: 'task-page' })]
    }))
    const resolveGoal = vi.fn()
    const harness = await connect({
      create,
      snapshot: vi.fn(async () => ({ serverNow: 1_700_000_000_000, tasks: [] })),
      resolveGoal
    })
    try {
      await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'Page task',
          prompt: 'Run from the page.',
          cadence: 'daily',
          timeOfDay: '09:00'
        }
      })
      expect(resolveGoal).not.toHaveBeenCalled()
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'project-1' }))
    } finally {
      await harness.close()
    }
  })

  it('accepts an explicit-offset run time for a one-time task', async () => {
    const created = task({
      id: 'task-once',
      cadence: 'once',
      runAt: Date.parse('2026-11-05T09:00:00+08:00'),
      timeOfDay: undefined
    })
    const create = vi.fn(async () => ({
      serverNow: 1_700_000_000_000,
      tasks: [created]
    }))
    const harness = await connect({
      create,
      snapshot: vi.fn(async () => ({ serverNow: 1_700_000_000_000, tasks: [] }))
    })
    try {
      const result = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'One-off review',
          prompt: 'Run once.',
          cadence: 'once',
          runAt: '2026-11-05T09:00:00+08:00'
        }
      })
      expect(result).toMatchObject({ structuredContent: { task: { id: 'task-once' } } })
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 'project-1',
          cadence: 'once',
          runAt: Date.parse('2026-11-05T09:00:00+08:00')
        })
      )
    } finally {
      await harness.close()
    }
  })

  it('rejects a project override in the tool schema', () => {
    expect(
      createScheduledTaskToolSchema.safeParse({
        name: 'Wrong project',
        prompt: 'Do not run.',
        cadence: 'daily',
        timeOfDay: '09:00',
        projectId: 'other-project'
      }).success
    ).toBe(false)
  })

  it('returns canonical schedule validation errors without creating a task', async () => {
    const create = vi.fn()
    const harness = await connect({ create, snapshot: vi.fn() })
    try {
      const result = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'Invalid cron',
          prompt: 'This must not be saved.',
          cadence: 'cron',
          cronExpression: 'not a cron expression'
        }
      })
      expect(result).toMatchObject({
        isError: true,
        structuredContent: { error: { code: 'invalid-request' } }
      })
      expect(create).not.toHaveBeenCalled()
    } finally {
      await harness.close()
    }
  })

  it('lists only the bound project and hides archived tasks by default', async () => {
    const snapshot = sinonSnapshot()
    const harness = await connect({ create: vi.fn(), snapshot: vi.fn(async () => snapshot) })
    try {
      const normal = await harness.client.callTool({
        name: LIST_SCHEDULED_TASKS_TOOL_NAME,
        arguments: {}
      })
      expect(normal).toMatchObject({
        structuredContent: {
          tasks: [{ id: 'active-1', projectId: 'project-1' }]
        }
      })

      const archived = await harness.client.callTool({
        name: LIST_SCHEDULED_TASKS_TOOL_NAME,
        arguments: { includeArchived: true }
      })
      expect(archived).toMatchObject({
        structuredContent: {
          tasks: [{ id: 'active-1' }, { id: 'archived-1' }]
        }
      })
    } finally {
      await harness.close()
    }
  })

  it('integrates with the real service for creation, project isolation, archive filtering, and IANA time zones', async () => {
    const repository = new MemoryScheduledTaskRepository()
    let id = 0
    const now = Date.parse('2026-11-04T00:00:00Z')
    const service = new ScheduledTaskService(repository, {
      now: () => now,
      createId: () => `task-${++id}`
    })
    await service.initialize({
      startRun: vi.fn(async () => {
        throw new Error('No run is expected in this test.')
      }),
      waitForRun: vi.fn(async () => {
        throw new Error('No run is expected in this test.')
      }),
      cancelRun: vi.fn(async () => {
        throw new Error('No run is expected in this test.')
      })
    })
    const harness = await connect(service)
    try {
      const created = await harness.client.callTool({
        name: CREATE_SCHEDULED_TASK_TOOL_NAME,
        arguments: {
          name: 'Shanghai evidence review',
          prompt: 'Review the evidence every morning.',
          cadence: 'daily',
          timeOfDay: '09:00',
          timeZone: 'Asia/Shanghai'
        }
      })
      expect(created).toMatchObject({
        structuredContent: {
          task: {
            id: 'task-1',
            projectId: 'project-1',
            timeZone: 'Asia/Shanghai',
            permissionMode: 'confirm',
            nextRunAt: Date.parse('2026-11-04T01:00:00Z')
          }
        }
      })

      await service.create({
        name: 'Other project review',
        prompt: 'This belongs to another project.',
        projectId: 'project-2',
        cadence: 'daily',
        timeOfDay: '10:00',
        timeZone: 'Asia/Shanghai',
        enabled: true
      })
      const active = await service.create({
        name: 'Active project review',
        prompt: 'Keep this task visible.',
        projectId: 'project-1',
        cadence: 'daily',
        timeOfDay: '11:00',
        timeZone: 'Asia/Shanghai',
        enabled: true
      })
      const archivedTask = active.tasks.find((task) => task.id === 'task-1')!
      await service.update({
        name: archivedTask.name,
        prompt: archivedTask.prompt,
        projectId: archivedTask.projectId,
        cadence: archivedTask.cadence,
        timeOfDay: archivedTask.timeOfDay,
        timeZone: archivedTask.timeZone,
        enabled: archivedTask.enabled,
        autoRetry: archivedTask.autoRetry,
        archivedAt: now,
        id: archivedTask.id,
        expectedUpdatedAt: archivedTask.updatedAt
      })

      const visible = await harness.client.callTool({
        name: LIST_SCHEDULED_TASKS_TOOL_NAME,
        arguments: {}
      })
      expect(visible).toMatchObject({
        structuredContent: {
          tasks: [{ id: 'task-3', projectId: 'project-1', timeZone: 'Asia/Shanghai' }]
        }
      })

      const withArchived = await harness.client.callTool({
        name: LIST_SCHEDULED_TASKS_TOOL_NAME,
        arguments: { includeArchived: true }
      })
      expect(withArchived).toMatchObject({
        structuredContent: {
          tasks: [
            { id: 'task-3', projectId: 'project-1' },
            { id: 'task-1', projectId: 'project-1' }
          ]
        }
      })
    } finally {
      await harness.close()
      await service.dispose()
    }
  })

  it('uses a stable server identity and surfaces service failures', async () => {
    const harness = await connect({
      create: vi.fn(),
      snapshot: vi.fn(async () => {
        throw new Error('Scheduled task storage is unavailable.')
      })
    })
    try {
      const result = await harness.client.callTool({
        name: LIST_SCHEDULED_TASKS_TOOL_NAME,
        arguments: {}
      })
      expect(result).toMatchObject({
        isError: true,
        structuredContent: {
          error: { code: 'service-error', message: 'Scheduled task storage is unavailable.' }
        }
      })
      expect(SCHEDULED_TASKS_MCP_SERVER_NAME).toBe('open-science-scheduled-tasks')
    } finally {
      await harness.close()
    }
  })
})

const sinonSnapshot = () => ({
  serverNow: 1_700_000_000_000,
  tasks: [
    task({ id: 'active-1' }),
    task({ id: 'archived-1', archivedAt: 1_700_000_000_000 }),
    task({ id: 'other-project', projectId: 'project-2' })
  ]
})

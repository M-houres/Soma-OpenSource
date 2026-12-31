import { join } from 'node:path'

import { DurableJsonRecoveryBarrierError, readDurableJsonFile, writeDurableJsonFile } from '@aipoch/durable-files'

import { scheduledTaskSchema, type ScheduledTask } from '../../shared/scheduled-tasks'

const SCHEDULED_TASKS_FILE = 'scheduled-tasks.json'
const SCHEDULED_TASKS_VERSION = 1 as const

type ScheduledTasksDocument = {
  version: typeof SCHEDULED_TASKS_VERSION
  tasks: ScheduledTask[]
}

const decodeDocument = (contents: string): ScheduledTask[] => {
  let value: unknown
  try {
    value = JSON.parse(contents)
  } catch {
    throw new DurableJsonRecoveryBarrierError('Scheduled task store is not valid JSON.')
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DurableJsonRecoveryBarrierError('Scheduled task store must contain an object.')
  }
  const record = value as Record<string, unknown>
  if (typeof record.version === 'number' && record.version > SCHEDULED_TASKS_VERSION) {
    throw new DurableJsonRecoveryBarrierError('Unsupported scheduled task store version.')
  }
  if (record.version !== SCHEDULED_TASKS_VERSION || !Array.isArray(record.tasks)) {
    throw new DurableJsonRecoveryBarrierError('Scheduled task store has an invalid format.')
  }
  const ids = new Set<string>()
  return record.tasks.map((entry) => {
    const parsed = scheduledTaskSchema.safeParse(entry)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      throw new DurableJsonRecoveryBarrierError(
        `Scheduled task store contains an invalid task at ${issue.path.join('.')}: ${issue.message}`
      )
    }
    if (ids.has(parsed.data.id)) {
      throw new DurableJsonRecoveryBarrierError(`Scheduled task store contains duplicate id: ${parsed.data.id}`)
    }
    ids.add(parsed.data.id)
    return parsed.data
  })
}

export class FileScheduledTaskRepository {
  private readonly filePath: string
  private writeTail = Promise.resolve()

  constructor(configRoot: string) {
    this.filePath = join(configRoot, SCHEDULED_TASKS_FILE)
  }

  async load(): Promise<ScheduledTask[]> {
    const result = await readDurableJsonFile(this.filePath, decodeDocument)
    return result.status === 'found' ? result.value : []
  }

  replace(tasks: readonly ScheduledTask[]): Promise<void> {
    const document: ScheduledTasksDocument = {
      version: SCHEDULED_TASKS_VERSION,
      tasks: tasks.map((task) => structuredClone(task))
    }
    const operation = this.writeTail.then(() =>
      writeDurableJsonFile(this.filePath, `${JSON.stringify(document, null, 2)}\n`)
    )
    this.writeTail = operation.catch(() => undefined)
    return operation
  }
}

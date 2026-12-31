import type {
  CreateScheduledTaskRequest,
  DeleteScheduledTaskRequest,
  ScheduledTaskActionRequest,
  ScheduledTaskNotebookReference,
  ScheduledTaskNotebookReferenceRequest,
  ScheduledTaskSnapshot,
  UpdateScheduledTaskRequest
} from '../scheduled-tasks'

import { callable, ELECTRON, RUNTIME_VALIDATED } from './definition'

export const contracts = {
  'scheduledTasks.list': callable<() => Promise<ScheduledTaskSnapshot>>()('scheduled-tasks', [
    'scheduled-tasks:list',
    ELECTRON,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'scheduledTasks.create': callable<
    (request: CreateScheduledTaskRequest) => Promise<ScheduledTaskSnapshot>
  >()('scheduled-tasks', [
    'scheduled-tasks:create',
    ELECTRON,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'scheduledTasks.update': callable<
    (request: UpdateScheduledTaskRequest) => Promise<ScheduledTaskSnapshot>
  >()('scheduled-tasks', [
    'scheduled-tasks:update',
    ELECTRON,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'scheduledTasks.delete': callable<
    (request: DeleteScheduledTaskRequest) => Promise<ScheduledTaskSnapshot>
  >()('scheduled-tasks', [
    'scheduled-tasks:delete',
    ELECTRON,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'scheduledTasks.runNow': callable<
    (request: ScheduledTaskActionRequest) => Promise<ScheduledTaskSnapshot>
  >()('scheduled-tasks', [
    'scheduled-tasks:run-now',
    ELECTRON,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'scheduledTasks.cancelRun': callable<
    (request: ScheduledTaskActionRequest) => Promise<ScheduledTaskSnapshot>
  >()('scheduled-tasks', [
    'scheduled-tasks:cancel-run',
    ELECTRON,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'scheduledTasks.getNotebookReference': callable<
    (
      request: ScheduledTaskNotebookReferenceRequest
    ) => Promise<ScheduledTaskNotebookReference | null>
  >()('scheduled-tasks', [
    'scheduled-tasks:get-notebook-reference',
    ELECTRON,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ])
} as const

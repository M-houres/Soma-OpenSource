import {
  scheduledTaskApplicationCommandContracts,
  type CreateScheduledTaskRequest,
  type DeleteScheduledTaskRequest,
  type ScheduledTaskActionRequest,
  type ScheduledTaskNotebookReference,
  type ScheduledTaskNotebookReferenceRequest,
  type ScheduledTaskSnapshot,
  type UpdateScheduledTaskRequest
} from '../../shared/scheduled-tasks'
import {
  defineApplicationCommand,
  defineApplicationCommandGroup,
  type ApplicationCommandInstallation,
  type ApplicationCommandRegistrar
} from '../application-command-router'

type ScheduledTaskCommandOwner = Readonly<{
  snapshot(): Promise<ScheduledTaskSnapshot>
  create(request: CreateScheduledTaskRequest): Promise<ScheduledTaskSnapshot>
  update(request: UpdateScheduledTaskRequest): Promise<ScheduledTaskSnapshot>
  delete(request: DeleteScheduledTaskRequest): Promise<ScheduledTaskSnapshot>
  runNow(request: ScheduledTaskActionRequest): Promise<ScheduledTaskSnapshot>
  cancelRun(request: ScheduledTaskActionRequest): Promise<ScheduledTaskSnapshot>
  getNotebookReference(
    request: ScheduledTaskNotebookReferenceRequest
  ): Promise<ScheduledTaskNotebookReference | null>
}>

const scheduledTaskApplicationCommands = Object.freeze({
  list: defineApplicationCommand<'scheduled-tasks:list', readonly [], ScheduledTaskSnapshot>(
    'scheduled-tasks:list',
    scheduledTaskApplicationCommandContracts.list
  ),
  create: defineApplicationCommand<
    'scheduled-tasks:create',
    readonly [CreateScheduledTaskRequest],
    ScheduledTaskSnapshot
  >('scheduled-tasks:create', scheduledTaskApplicationCommandContracts.create),
  update: defineApplicationCommand<
    'scheduled-tasks:update',
    readonly [UpdateScheduledTaskRequest],
    ScheduledTaskSnapshot
  >('scheduled-tasks:update', scheduledTaskApplicationCommandContracts.update),
  delete: defineApplicationCommand<
    'scheduled-tasks:delete',
    readonly [DeleteScheduledTaskRequest],
    ScheduledTaskSnapshot
  >('scheduled-tasks:delete', scheduledTaskApplicationCommandContracts.delete),
  runNow: defineApplicationCommand<
    'scheduled-tasks:run-now',
    readonly [ScheduledTaskActionRequest],
    ScheduledTaskSnapshot
  >('scheduled-tasks:run-now', scheduledTaskApplicationCommandContracts.runNow),
  cancelRun: defineApplicationCommand<
    'scheduled-tasks:cancel-run',
    readonly [ScheduledTaskActionRequest],
    ScheduledTaskSnapshot
  >('scheduled-tasks:cancel-run', scheduledTaskApplicationCommandContracts.cancelRun),
  getNotebookReference: defineApplicationCommand<
    'scheduled-tasks:get-notebook-reference',
    readonly [ScheduledTaskNotebookReferenceRequest],
    ScheduledTaskNotebookReference | null
  >(
    'scheduled-tasks:get-notebook-reference',
    scheduledTaskApplicationCommandContracts.getNotebookReference
  )
})

const scheduledTaskApplicationCommandGroup = defineApplicationCommandGroup('scheduled-tasks', [
  scheduledTaskApplicationCommands.cancelRun,
  scheduledTaskApplicationCommands.create,
  scheduledTaskApplicationCommands.delete,
  scheduledTaskApplicationCommands.getNotebookReference,
  scheduledTaskApplicationCommands.list,
  scheduledTaskApplicationCommands.runNow,
  scheduledTaskApplicationCommands.update
] as const)

const registerScheduledTaskApplicationCommands = (
  registrar: ApplicationCommandRegistrar,
  owner: ScheduledTaskCommandOwner
): ApplicationCommandInstallation => {
  const scope = registrar.createScope()
  try {
    scope.registerGroup(scheduledTaskApplicationCommandGroup, {
      'scheduled-tasks:list': () => owner.snapshot(),
      'scheduled-tasks:create': ({ args }) => owner.create(args[0]),
      'scheduled-tasks:update': ({ args }) => owner.update(args[0]),
      'scheduled-tasks:delete': ({ args }) => owner.delete(args[0]),
      'scheduled-tasks:run-now': ({ args }) => owner.runNow(args[0]),
      'scheduled-tasks:cancel-run': ({ args }) => owner.cancelRun(args[0]),
      'scheduled-tasks:get-notebook-reference': ({ args }) => owner.getNotebookReference(args[0])
    })
    return scope.complete()
  } catch (error) {
    scope.rollback()
    throw error
  }
}

export {
  registerScheduledTaskApplicationCommands,
  scheduledTaskApplicationCommandGroup,
  scheduledTaskApplicationCommands
}
export type { ScheduledTaskCommandOwner }

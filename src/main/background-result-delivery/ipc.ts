import type {
  BackgroundResultDeliveryProjectRequest,
  BackgroundResultDeliveryRetryResult,
  BackgroundResultDeliverySessionRequest,
  ProjectBackgroundActivity,
  SessionBackgroundResultActivity
} from '../../shared/background-result-delivery'
import { ipcMainHandle } from '../ipc-handler-registry'
import { ApplicationCommandError } from '../../shared/application-command-contract'
import type { BackgroundResultDeliveryRepository } from './repository'
import type { ResolvedBackgroundResultSource } from './source-resolver'
import type { SomaCaseProjectAccessGate } from '../soma-cases/project-access-policy'

type BackgroundResultDeliveryIpcRepository = Pick<
  BackgroundResultDeliveryRepository,
  'listAwaitingAgent' | 'listProjectVisible'
>

type BackgroundResultDeliveryIpcOptions = Readonly<{
  resolveSources(
    deliveries: Awaited<ReturnType<BackgroundResultDeliveryRepository['listProjectVisible']>>
  ): Promise<ResolvedBackgroundResultSource[]>
  projectAccessGate: SomaCaseProjectAccessGate
  resolveSessionProjectId(sessionId: string): Promise<string | undefined>
  retrySession(sessionId: string): Promise<number>
}>

type ProjectVisibleDelivery = Awaited<
  ReturnType<BackgroundResultDeliveryRepository['listProjectVisible']>
>[number]

export type BackgroundResultActivityOwner = Readonly<{
  sessionActivity(
    request: BackgroundResultDeliverySessionRequest
  ): Promise<SessionBackgroundResultActivity>
  projectActivity(
    request: BackgroundResultDeliveryProjectRequest
  ): Promise<ProjectBackgroundActivity>
  retrySession(
    request: BackgroundResultDeliverySessionRequest
  ): Promise<BackgroundResultDeliveryRetryResult>
}>

export const createBackgroundResultActivityOwner = (
  repository: BackgroundResultDeliveryIpcRepository,
  options: BackgroundResultDeliveryIpcOptions
): BackgroundResultActivityOwner => {
  const visibleDeliveries = async (
    deliveries: readonly Awaited<
      ReturnType<BackgroundResultDeliveryRepository['listProjectVisible']>
    >[number][],
    projectId: string,
    sessionId?: string
  ): Promise<ProjectVisibleDelivery[]> => {
    const scoped = deliveries.filter(
      (delivery) =>
        delivery.projectId === projectId &&
        (sessionId === undefined || delivery.sessionId === sessionId)
    )
    const allowedProjectIds = await options.projectAccessGate.filterProjectIds(
      scoped.map(({ projectId: deliveryProjectId }) => deliveryProjectId)
    )
    return scoped.filter(({ projectId: deliveryProjectId }) =>
      allowedProjectIds.has(deliveryProjectId)
    )
  }

  return {
    sessionActivity: async (request) => {
      if (typeof request?.sessionId !== 'string' || !request.sessionId) {
        throw new ApplicationCommandError(
          'invalid-command-arguments',
          'A Session identity is required.'
        )
      }
      let projectId: string | undefined
      try {
        projectId = await options.resolveSessionProjectId(request.sessionId)
      } catch {
        return { active: [], awaitingAgent: [] }
      }
      if (!projectId) return { active: [], awaitingAgent: [] }
      await options.projectAccessGate.assertProjectAccess(projectId)
      const deliveries = await visibleDeliveries(
        await repository.listAwaitingAgent(request.sessionId),
        projectId,
        request.sessionId
      )
      const activities = (await options.resolveSources(deliveries)).filter(
        ({ activity }) =>
          activity.projectId === projectId && activity.sessionId === request.sessionId
      )
      return {
        active: [],
        awaitingAgent: activities.map(({ activity }) => activity)
      }
    },
    retrySession: async (request) => {
      if (typeof request?.sessionId !== 'string' || !request.sessionId) {
        throw new ApplicationCommandError(
          'invalid-command-arguments',
          'A Session identity is required.'
        )
      }
      const projectId = await options.resolveSessionProjectId(request.sessionId)
      if (!projectId) {
        throw new ApplicationCommandError('command-failed', 'The Session does not exist.')
      }
      await options.projectAccessGate.assertProjectAccess(projectId)
      return { requeued: await options.retrySession(request.sessionId) }
    },
    projectActivity: async (request) => {
      if (typeof request?.projectId !== 'string' || !request.projectId) {
        throw new ApplicationCommandError(
          'invalid-command-arguments',
          'A project identity is required.'
        )
      }
      await options.projectAccessGate.assertProjectAccess(request.projectId)
      const deliveries = await visibleDeliveries(
        await repository.listProjectVisible(request.projectId, 201),
        request.projectId
      )
      const activities = (await options.resolveSources(deliveries.slice(0, 200))).filter(
        ({ activity }) => activity.projectId === request.projectId
      )
      return {
        items: activities.map(({ activity }) => activity),
        truncated: deliveries.length > 200
      }
    }
  }
}

const registerBackgroundResultDeliveryIpcHandlers = (
  owner: BackgroundResultActivityOwner
): void => {
  ipcMainHandle('background-result-delivery:session-activity', (_event, request) =>
    owner.sessionActivity(request)
  )
  ipcMainHandle('background-result-delivery:project-activity', (_event, request) =>
    owner.projectActivity(request)
  )
  ipcMainHandle('background-result-delivery:retry-session', (_event, request) =>
    owner.retrySession(request)
  )
}

export { registerBackgroundResultDeliveryIpcHandlers }
export type { BackgroundResultDeliveryIpcOptions, BackgroundResultDeliveryIpcRepository }

import { createSpecialistElectronSurface } from '../desktop-surface-declarations'
import { runtimeMetadata } from '../runtime-metadata'
import {
  LIFECYCLE_CHANNELS,
  MAIN_SESSION_DETAILS_LIFECYCLE_CLIENT_ID
} from '../../shared/lifecycle-events'
import type { LoadAllSessionsResult } from '../../shared/session-persistence'
import { createAcpRuntime } from '../acp/runtime-composition'
import type { ApplicationEvents } from '../application-events'
import { type ApplicationModuleBuilder } from '../application-runtime'
import { ArtifactReproducibilityAttemptOwner } from '../artifacts/artifact-reproducibility-lifecycle'
import { createComputeIpcModule } from '../compute/ipc'
import { type DiagnosticOperation } from '@aipoch/diagnostics/node'
import { createLogger, errorLogFields } from '@aipoch/diagnostics/node'
import { createSessionDetailsOwner } from '../session-details/owner'
import type { SessionPersistenceCommands } from '../session-persistence/coordinator'
import {
  coordinateSessionPersistenceWithProjectDeletions,
  createDefaultReviewRepository,
  createSessionPersistenceHandlersWithAttributionAuthority,
  withSessionDeletionCleanup
} from '../session-persistence/ipc'
import { MainMessageAttributionAuthority } from '../session-persistence/message-attribution-authority'
import { SettingsService } from '../settings/service'
import { createSpecialistApplicationOwner } from '../specialist/application-commands'
import { MarketplaceService } from '../specialist/marketplace/service'
import { SpecialistPackageService } from '@aipoch/specialists/node'
import { SpecialistService } from '../specialist/service'
import { SessionBindingService } from '../specialist/session-binding'
import { SessionSpecialistReconfiguration } from '../specialist/session-reconfiguration'
import { resolveConfigRoot } from '../storage-root'
import { createUploadCommandOwner } from '../uploads/command-owner'
import { WslSetupSessionOwner } from '../wsl/wsl-setup-session-owner'

export async function composeSessionSurfaces({
  surfaceAdapters,
  reportMarketplaceProgress,
  applicationEvents,
  wslSetupSessions,
  settingsService,
  messageAttributionAuthority,
  configRoot,
  artifactReproducibilityAttemptOwnerRef,
  sessionPersistenceCoordinator,
  uploadCommandOwner,
  reviewRepository,
  startupSessionDetails,
  sessionPersistenceBackend,
  specialistService,
  specialistPackageService,
  marketplaceService,
  sessionBindingService,
  sessionSpecialistReconfiguration,
  computeService,
  runtime,
  translate,
  resolveProjectCaseId,
  modules,
  composition
}: {
  reportMarketplaceProgress?: (
    clientId: string,
    progress: import('../../shared/specialist-marketplace').MarketplaceDownloadProgress
  ) => void
  surfaceAdapters: import('../runtime-electron-wiring').NamedElectronSurfaceAdapter[]
  applicationEvents: ApplicationEvents
  wslSetupSessions: WslSetupSessionOwner
  settingsService: SettingsService
  messageAttributionAuthority: MainMessageAttributionAuthority
  configRoot: ReturnType<typeof resolveConfigRoot>
  artifactReproducibilityAttemptOwnerRef: {
    current?: ArtifactReproducibilityAttemptOwner
  }
  sessionPersistenceCoordinator: SessionPersistenceCommands
  uploadCommandOwner: ReturnType<typeof createUploadCommandOwner>
  reviewRepository: ReturnType<typeof createDefaultReviewRepository>
  startupSessionDetails: { current: LoadAllSessionsResult['sessions'] | undefined }
  sessionPersistenceBackend: ReturnType<typeof coordinateSessionPersistenceWithProjectDeletions>
  specialistService: SpecialistService
  specialistPackageService: SpecialistPackageService
  marketplaceService: MarketplaceService
  sessionBindingService: SessionBindingService
  sessionSpecialistReconfiguration: SessionSpecialistReconfiguration
  computeService: ReturnType<typeof createComputeIpcModule>['computeService']
  runtime: ReturnType<typeof createAcpRuntime>
  translate: import('../locale/main-process-messages').NativeTranslator
  resolveProjectCaseId?: (projectId: string) => Promise<string | undefined>
  modules: ApplicationModuleBuilder
  composition: DiagnosticOperation
}): Promise<{
  sessionPersistenceHandlers: ReturnType<
    typeof createSessionPersistenceHandlersWithAttributionAuthority
  >
  sessionDetailsOwner: ReturnType<typeof createSessionDetailsOwner>
  specialistApplicationOwner: ReturnType<typeof createSpecialistApplicationOwner>
}> {
  // Wire Session deletion to the binding stores so stale capabilities cannot reappear on restart.
  // The renderer calls sessions:delete-session (via sessionPersistenceBackend) and acp:delete-session
  // separately; both paths should clear the binding. Override the backend deleteSession callback here
  // so all durable-path deletions — regardless of whether the ACP session was attached — clear the
  // binding in one place.
  const originalDeleteSession =
    sessionPersistenceBackend.deleteSession.bind(sessionPersistenceBackend)
  const deleteSessionWithCleanup = withSessionDeletionCleanup(
    withSessionDeletionCleanup(originalDeleteSession, (_projectId, sessionId) =>
      sessionSpecialistReconfiguration.clearSession(sessionId)
    ),
    (_projectId, sessionId) => wslSetupSessions.forget(sessionId)
  )
  sessionPersistenceBackend.deleteSession = async (projectId, sessionId) => {
    const owner = artifactReproducibilityAttemptOwnerRef.current
    const operation = (): Promise<void> => deleteSessionWithCleanup(projectId, sessionId)
    if (owner) await owner.withSessionStopped(projectId, sessionId, operation)
    else await operation()
  }
  const sessionPersistenceHandlers = createSessionPersistenceHandlersWithAttributionAuthority(
    sessionPersistenceBackend,
    reviewRepository,
    messageAttributionAuthority,
    async () => {
      try {
        await computeService.startQueueReconciliation({ retryFailedOnly: true })
      } catch (error) {
        // Keep the catalog diagnostics and affected-file recovery UI readable while dispatch is blocked.
        createLogger('compute-integrity').warn(
          'Compute queue recovery remains blocked',
          errorLogFields(error)
        )
      }
    }
  )
  const sessionDetailsOwner = await modules.add(
    {
      appVersion: runtimeMetadata().version,
      configRoot,
      settingsService,
      sessionPersistenceBackend,
      sessionPersistenceCoordinator,
      resolveProjectCaseId
    },
    (dependencies) => {
      const log = createLogger('session-details')
      // Session titles and descriptions are composed locally from the first user message. No
      // inference runner or target resolver is supplied, so the owner never spends a model turn
      // (and ~20 points) on metadata for a new Session.
      const owner = createSessionDetailsOwner({
        sessions: {
          listSessions: async () =>
            (await dependencies.sessionPersistenceBackend.loadAll()).sessions,
          mutateSession: (projectId, sessionId, mutation) =>
            dependencies.sessionPersistenceCoordinator.mutateSessionDetailsAuthority(
              projectId,
              sessionId,
              (session) => {
                const result = mutation(session)
                return result.kind === 'write' ? result.session : undefined
              }
            )
        },
        lifecycle: {
          publish: (session) =>
            applicationEvents.publish(LIFECYCLE_CHANNELS.sessionUpdated, {
              session,
              originClientId: MAIN_SESSION_DETAILS_LIFECYCLE_CLIENT_ID
            })
        },
        log
      })
      return {
        name: 'session-details',
        capability: owner,
        start: async () => {
          composition.phase('session-details-recovery')
          const candidates = startupSessionDetails.current
          startupSessionDetails.current = undefined
          await owner.start(candidates)
          composition.phase('session-details-ready')
        },
        dispose: async () => {
          await owner.shutdown()
        }
      }
    }
  )
  const specialistApplicationOwner = createSpecialistApplicationOwner({
    service: specialistService,
    packages: specialistPackageService,
    uploads: uploadCommandOwner,
    marketplace: marketplaceService,
    sessionReconfiguration: sessionSpecialistReconfiguration,
    onProfilesChanged: () => void runtime.requestSkillsReload(),
    disposeMarketplace: (id) => marketplaceService.dispose(id),
    desktop: {
      service: specialistService,
      packages: specialistPackageService,
      marketplace: marketplaceService,
      bindings: sessionBindingService,
      translate,
      reportProgress: (clientId, progress) => reportMarketplaceProgress?.(clientId, progress)
    }
  })
  specialistService.subscribe(() =>
    applicationEvents.publish('specialist:catalog-changed', undefined)
  )
  surfaceAdapters.push(
    createSpecialistElectronSurface({
      specialistService,
      sessionBindingService,
      sessionSpecialistReconfiguration,
      onProfilesChanged: () => void runtime.requestSkillsReload(),
      specialistPackageService,
      marketplaceService,
      specialistApplicationOwner,
      translate
    })
  )
  return { sessionPersistenceHandlers, sessionDetailsOwner, specialistApplicationOwner }
}

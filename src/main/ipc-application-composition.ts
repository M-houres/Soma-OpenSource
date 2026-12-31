import { hasPendingLifecycleSettlement, waitForLifecycleSettlement } from './lifecycle-settlement'
import {
  createLogger,
  diagnosticErrorFields,
  type DiagnosticOperation
} from '@aipoch/diagnostics/node'
import type { ArtifactReproducibilityCheckState } from '../shared/artifact-reproducibility'
import type { SessionSummary } from '../shared/session-persistence'
import { type AppIconPreview, type AppIconVariant } from '../shared/settings'
import type { UploadTransferProgress } from '../shared/uploads'
import { createAcpRuntime } from './acp/runtime-composition'
import type { ApplicationCommandComposition } from './application-command-composition-contract'
import { createApplicationEventModule, type ApplicationEventSource } from './application-events'
import { type ApplicationModuleBuilder } from './application-runtime'
import { ArchiveCoordinator } from './archive/coordinator'
import { somaReleaseFeatures } from '../shared/soma-release-features'
import { composeAgentActivation } from './composition/agent-activation'
import { composeAgentCompletion, composeAgentWorkflows } from './composition/agent-completion'
import { composeAgentControls } from './composition/agent-controls'
import { composeAgentRuntime } from './composition/agent-runtime'
import { registerApplicationCommandComposition } from './composition/application-commands'
import { composeArtifactSurfaces } from './composition/artifact-surfaces'
import { composeBackendLifecycle } from './composition/backend-lifecycle'
import { composeBackgroundResults } from './composition/background-results'
import { composeCommandDependencies } from './composition/command-dependencies'
import { composeComputeAdmission, composeComputeServices } from './composition/compute'
import { composeComputeRecovery } from './composition/compute-recovery'
import { composeConnectorRecovery, composeConnectors } from './composition/connectors'
import { composeDelegation } from './composition/delegation'
import { composeDesktopUtilities } from './composition/desktop-utilities'
import { composeDocumentReading } from './composition/document-reading'
import { composeHandoff, composeStorageHandoff } from './composition/handoff'
import { composeManagedFiles } from './composition/managed-files'
import { composeNotebookBridge } from './composition/notebook-bridge'
import { composeNotebookRuntime } from './composition/notebook-runtime'
import { composeNotebookSurfaces } from './composition/notebook-surfaces'
import { composeNotifications } from './composition/notifications'
import { composeProjectLifecycle, composeProjectRecovery } from './composition/project-lifecycle'
import {
  createSomaCaseProjectAccessGate,
  guardComputeHandlers,
  guardManagedFileVersionHandlers,
  guardPreviewStateRepository,
  guardProjectFilesHandlers,
  guardProjectSessionAvailability,
  guardSessionPersistenceHandlers
} from './soma-cases/project-access-policy'
import { sweepOrphanedSessionPackageStaging } from './session-package/cleanup'
import { composeResearchCatalog } from './composition/research-catalog'
import { registerReviewerComposition } from './composition/reviewer'
import { composeSessionAuthority } from './composition/session-authority'
import { composeSessionFoundation } from './composition/session-foundation'
import {
  composeSessionPackageSurfaces,
  composeSessionPackages
} from './composition/session-packages'
import { composeSessionProjection } from './composition/session-projection'
import { composeSessionSurfaces } from './composition/session-surfaces'
import { composeSettingsBootstrap } from './composition/settings-bootstrap'
import { composeSettingsEffects } from './composition/settings-effects'
import { composeSideChat } from './composition/side-chat'
import {
  composeSessionSpecialists,
  composeSpecialistCatalog,
  composeSpecialistPackages
} from './composition/specialists'
import { composeStorageStartup } from './composition/storage-startup'
import { composeUploadStorage } from './composition/upload-storage'
import { SessionEnabledComputeHostsOwner } from './compute/session-enabled-hosts-owner'
import {
  createConnectorApprovalElectronSurface,
  createCoreElectronSurfaces,
  createElectronSurfaceAdapter
} from './desktop-surface-declarations'
import { LocalePreferenceOwner } from './locale/owner'
import { createManagedPreviewProtocolHandler } from './managed-preview-handler'
import { runtimeMetadata } from './runtime-metadata'
import { FileScheduledTaskRepository } from './scheduled-tasks/repository'
import { createScheduledNotebookExecutor } from './scheduled-tasks/notebook-executor'
import { ScheduledTaskService } from './scheduled-tasks/service'
import { resolveConfigRoot, resolveDataRoot } from './storage-root'
import { FileTaskRunJournal } from './tasks/task-run-journal'
import { evaluateRunSkillAdmission, type RunAdmissionInput } from './specialist/run-admission'
import { projectTaskRuntimeEvents } from './web-service/application-event-projections'
import { HeadlessTaskApi } from './web-service/task-api'

import { QUIT_SHUTDOWN_BUDGET_MS, type ShutdownStepOutcome } from './lifecycle-shutdown'
import { type NativeTranslator } from './locale/main-process-messages'
import type { PreviewProtocolRegistrar } from './managed-preview-protocol'
import { TaskNotificationService } from './notifications/task-notifications'
import { PermissionApprovalPresence } from './permission-approval-presence'
import { installRendererBroadcastEventHub } from './renderer-broadcast'
import {
  type ElectronRuntimeAdapterInterfaces,
  type NamedElectronSurfaceAdapter
} from './runtime-electron-wiring'
import { type SessionDeletion } from './session-persistence/coordinator'
import { sessionGoalContext } from '../shared/session-goal'
import {
  createWebSessionPersistenceFlush,
  type RendererSessionPersistenceFlushPolicy,
  type RendererSessionPersistenceSurface
} from './session-persistence/flush-protocol'
import type { SettingsDocumentStore } from './settings/document-store'
import type { WindowSettingsCapabilities } from './settings/service-capabilities'
import { detectActiveSessions } from './storage/detect-active'
import {
  isMigrationInProgress,
  isMigrationPending,
  withDataRootWrite
} from './storage/migration-state'
import type { TaskControlPorts } from './tasks/task-control-ports'
import type { TaskAgentPort } from './tasks/task-runner'
import type { TrayNavigationSession } from './tray-navigation'

export type IpcRegistrationOptions = {
  notificationDelivery?: (
    translate: NativeTranslator
  ) => import('./notifications/desktop-delivery').DesktopNotificationDelivery
  mainEntryPath: string
  // Startup and the application runtime share one settings.json transaction owner. Tests and
  // non-desktop compositions may omit it and receive the existing default store.
  settingsStore?: SettingsDocumentStore
  translate?: NativeTranslator
  localeOwner?: LocalePreferenceOwner
  systemLanguageTags?: readonly string[]
  reportOfficePreviewState?: (
    clientId: string,
    state: import('../shared/office-preview').OfficePreviewRuntimeState
  ) => void
  canRequestDesktopCredential?: () => boolean
  reportMarketplaceProgress?: (
    clientId: string,
    progress: import('../shared/specialist-marketplace').MarketplaceDownloadProgress
  ) => void
  reportReproducibilityCheck?: (clientId: string, state: ArtifactReproducibilityCheckState) => void
  reportUploadProgress?: (clientId: string, progress: UploadTransferProgress) => void
  managedPreviewProtocol?: PreviewProtocolRegistrar
  // Headless web-serve launches (--serve) have no local desktop user; task notifications are
  // disabled there by contract, not just incidentally via Notification.isSupported().
  headless?: boolean
  // Applies a newly-selected app-icon variant to the window + dock/taskbar and the Windows tray.
  // Supplied by the desktop startup path; absent in web/headless mode (no local window to re-skin).
  onAppIconVariantChanged?: (variant: AppIconVariant) => void
  // Renders the built-in icon variants to preview data URLs for the Appearance picker.
  listAppIconPreviews?: () => AppIconPreview[]
  // Flushes renderer-owned Session/Preview state after backend teardown and before an in-place
  // handoff (update install or data-root switch). Desktop startup supplies the late-bound window.
  confirmRendererDurability?: (
    policy?: RendererSessionPersistenceFlushPolicy,
    surface?: RendererSessionPersistenceSurface
  ) => Promise<boolean>
  notifyRendererDurabilityAborted?: () => void
  // Electron owns BrowserWindow creation while the Node runtime owns connector orchestration.
  // Supplying this factory keeps the runtime free of a direct Electron import.
  createResearchBrowserPage?: import('./connectors/research-browser').ResearchBrowserPageFactory
  // Retained as an explicit startup marker while the app owns the only handoff composition.
  handoffRuntime?: 'production'
}

export type ApplicationRuntimeInterfaces = {
  fetchPreview: (request: Request) => Promise<Response>
  openSessionPackageFile: (path: string | null) => void
  applicationCommands: Pick<
    ApplicationCommandComposition,
    'localWeb' | 'remoteWeb' | 'task' | 'desktop'
  >
  applicationEvents: ApplicationEventSource
  permissionApprovalPresence: PermissionApprovalPresence
  bindRemoteAccess: ApplicationCommandComposition['bindRemoteAccess']
  taskNotifications: Pick<
    TaskNotificationService,
    'setActivationHandler' | 'setAttentionHandlers' | 'setPendingOpenSession'
  >
  notificationInbox: Pick<
    import('./notifications/notification-inbox-controller').NotificationInboxController,
    'configureDesktop' | 'syncViewState' | 'handleAppFocus' | 'handleWindowCreated' | 'refreshBadge'
  >
  settingsService: WindowSettingsCapabilities
  commitClosePreference: (
    preference: Parameters<WindowSettingsCapabilities['setClosePreference']>[0]
  ) => Promise<void>
  taskAgent: TaskAgentPort
  taskControls: TaskControlPorts
  computePreferences: Pick<SessionEnabledComputeHostsOwner, 'withReservation' | 'set'>
  sessionDeletionCapability: Pick<SessionDeletion, 'setSessionDeletionHandlers'>
  archiveCapability: Pick<ArchiveCoordinator, 'isSessionAvailableById' | 'setMarkReadSessions'>
  detectActiveSessions: () => ReturnType<typeof detectActiveSessions>
  listTrayNavigationSessions: () => Promise<readonly TrayNavigationSession[]>
  prepareDesktopUpdate: import('./update/strategy').InstallGate
  inspectDesktopUpdate: () => Promise<import('./update/strategy').InstallReadiness>
  abortDesktopUpdate: () => void
  hasActivePackageTransfer: () => boolean
  hasActiveReviewerWork: () => boolean
  getActiveSettingsInstallId: () => string | undefined
  holdSettingsInstallAdmission: () => () => void
  prepareForQuit: () => Promise<Extract<ShutdownStepOutcome, 'completed' | 'timeout' | 'failed'>>
  abortQuitPreparation: () => void
}

type ApplicationModuleInterfaces = ApplicationRuntimeInterfaces & {
  readonly electronAdapters: ElectronRuntimeAdapterInterfaces
}

export type IpcRegistration = ApplicationRuntimeInterfaces & {
  dispose: () => Promise<void>
}

// Constructs application-owned modules and their narrow Electron adapter interfaces. The factory does
// not register a channel or protocol; transport installation happens only after construction succeeds.
export const createApplicationModules = async (
  {
    mainEntryPath,
    settingsStore,
    managedPreviewProtocol,
    headless = false,
    translate: suppliedTranslator,
    localeOwner: suppliedLocaleOwner,
    systemLanguageTags,
    reportUploadProgress,
    reportOfficePreviewState,
    canRequestDesktopCredential,
    reportMarketplaceProgress,
    reportReproducibilityCheck,
    notificationDelivery,
    onAppIconVariantChanged,
    listAppIconPreviews,
    confirmRendererDurability = () => Promise.resolve(true),
    notifyRendererDurabilityAborted = () => undefined,
    createResearchBrowserPage
  }: IpcRegistrationOptions,
  modules: ApplicationModuleBuilder,
  composition: DiagnosticOperation
): Promise<ApplicationModuleInterfaces> => {
  const beforeComputeAdapters: NamedElectronSurfaceAdapter[] = []
  const beforeAcpAdapters: NamedElectronSurfaceAdapter[] = []
  const afterAcpAdapters: NamedElectronSurfaceAdapter[] = []
  let surfaceAdapters = beforeComputeAdapters
  const declareElectronAdapter = (name: string, install: () => void | (() => void)): void => {
    surfaceAdapters.push(createElectronSurfaceAdapter(name, install))
  }
  const applicationEvents = await modules.add(
    installRendererBroadcastEventHub,
    createApplicationEventModule
  )
  const permissionApprovalPresence = new PermissionApprovalPresence()
  const webSessionPersistenceFlush = createWebSessionPersistenceFlush(applicationEvents)
  const settingsBootstrap = await composeSettingsBootstrap({
    applicationEvents,
    permissionApprovalPresence,
    getRuntimeRef: () => runtimeRef,
    getSpecialistDomain: () => specialistCatalog.specialistDomain,
    getSpecialistService: () => specialistCatalog.specialistService,
    mainEntryPath,
    settingsStore,
    headless,
    modules
  })
  // The temporary in-process desktop path supplies its early startup owner. Node creates the
  // same owner against the existing serialized settings store; never introduce another writer.
  const localeOwner =
    suppliedLocaleOwner ??
    new LocalePreferenceOwner(
      systemLanguageTags ?? [runtimeMetadata().locale],
      settingsBootstrap.settingsRepository,
      (await settingsBootstrap.settingsRepository.getSettings()).localePreference
    )
  const translate = suppliedTranslator ?? localeOwner.t.bind(localeOwner)
  const projectAccessGate = createSomaCaseProjectAccessGate()
  if (!suppliedLocaleOwner) {
    await modules.add(undefined, () => {
      const unsubscribe = localeOwner.subscribe((snapshot) =>
        applicationEvents.publish('locale:changed', snapshot)
      )
      return {
        name: 'locale-events',
        capability: undefined,
        rollback: unsubscribe,
        dispose: unsubscribe
      }
    })
  }
  const storageStartup = await composeStorageStartup({
    applicationEvents,
    ...settingsBootstrap,
    headless,
    composition
  })
  const uploadStorage = await composeUploadStorage({ storageStartup })
  // Session reads and permission scope validation both need a late-bound view of ACP ownership:
  // startup runs before the runtime exists, while later reads must preserve live prompt state.
  const runtimeRef: { current: ReturnType<typeof createAcpRuntime> | undefined } = {
    current: undefined
  }
  const somaCaseProjectResolverRef: {
    current?: (projectId: string) => Promise<string | undefined>
  } = {}
  const backgroundResults = await composeBackgroundResults({
    applicationEvents,
    ...settingsBootstrap,
    runtimeRef,
    getSessionRepository: () => sessionFoundation.sessionRepository,
    getSessionPersistenceCoordinator: () => sessionAuthority.sessionPersistenceCoordinator,
    getNotebookCommands: () => notebookRuntime.notebookCommands,
    getJobRepository: () => computeAdmission.jobRepository,
    getHostRepository: () => computeAdmission.hostRepository,
    modules
  })
  const sessionFoundation = await composeSessionFoundation({
    ...settingsBootstrap,
    runtimeRef,
    modules
  })
  const sessionPackages = await composeSessionPackages({
    ...settingsBootstrap,
    ...storageStartup,
    uploadRepository: uploadStorage.uploadRepository,
    ...sessionFoundation,
    getDetectSessionExportBlockingSessions: () =>
      projectLifecycle.detectSessionExportBlockingSessions,
    modules
  })
  const managedFiles = composeManagedFiles({
    ...settingsBootstrap,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    ...sessionFoundation,
    projectAccessGate,
    getNotebookInputRegistry: () => sessionAuthority.notebookInputRegistry,
    // Catalog access begins after composition, sharing the application's sole Literature owner.
    readLiteratureItems: (itemIds) => researchCatalog.literatureCatalog.getMany(itemIds)
  })
  const sessionAuthority = await composeSessionAuthority({
    uploadRepository: uploadStorage.uploadRepository,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    runtimeRef,
    ...sessionFoundation,
    ...sessionPackages,
    ...managedFiles,
    getDelegatedWorkRef: () => delegation.delegatedWorkRef,
    composition
  })
  const documentReading = await composeDocumentReading({
    sessionPackageService: sessionPackages.sessionPackageService,
    declareElectronAdapter,
    applicationEvents,
    pdfUploadImporter: uploadStorage.pdfUploadImporter,
    uploadRepository: uploadStorage.uploadRepository,
    ...sessionFoundation,
    ...managedFiles,
    ...sessionAuthority,
    modules,
    settingsService: settingsBootstrap.settingsService,
    projectAccessGate
  })
  const projectLifecycle = composeProjectLifecycle({
    applicationEvents,
    ...storageStartup,
    uploadRepository: uploadStorage.uploadRepository,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    runtimeRef,
    ...backgroundResults,
    ...sessionFoundation,
    ...sessionPackages,
    ...managedFiles,
    ...sessionAuthority,
    getNotebookService: () => notebookRuntime.notebookService,
    clearSessionCredentials: (sessionId) =>
      connectors.credentialRequestBroker.clearSession(sessionId),
    projectAccessGate
  })
  const acpSessionAvailability = guardProjectSessionAvailability(
    projectLifecycle.archiveCoordinator,
    projectAccessGate
  )
  const sessionProjection = composeSessionProjection({
    ...settingsBootstrap,
    ...sessionFoundation,
    ...sessionAuthority,
    ...projectLifecycle
  })
  const backendTeardownOwnedByCoordinator: { current: boolean } = { current: false }
  const notebookRuntime = await composeNotebookRuntime({
    applicationEvents,
    ...settingsBootstrap,
    ...backgroundResults,
    ...managedFiles,
    ...sessionAuthority,
    ...projectLifecycle,
    backendTeardownOwnedByCoordinator,
    translate,
    modules,
    composition
  })
  const specialistCatalog = await composeSpecialistCatalog({ ...settingsBootstrap, composition })
  const researchCatalog = await composeResearchCatalog({
    applicationEvents,
    ...settingsBootstrap,
    uploadRepository: uploadStorage.uploadRepository,
    ...managedFiles,
    ...sessionAuthority,
    ...documentReading,
    ...specialistCatalog,
    projectAccessGate,
    modules
  })
  const specialistPackages = await composeSpecialistPackages({
    ...settingsBootstrap,
    ...sessionFoundation,
    ...specialistCatalog,
    ...researchCatalog,
    composition
  })
  const sessionSpecialists = composeSessionSpecialists({
    runtimeRef,
    ...sessionFoundation,
    ...sessionAuthority,
    ...sessionProjection,
    ...specialistCatalog
  })
  const agentCompletion = await composeAgentCompletion({
    declareElectronAdapter,
    ...notebookRuntime,
    ...specialistCatalog,
    modules
  })
  const notifications = composeNotifications({
    surfaceAdapters,
    settingsBootstrap,
    storageStartup,
    sessionAuthority,
    notificationDelivery,
    headless,
    translate
  })
  const connectors = await composeConnectors({
    canRequestDesktopCredential,
    ...settingsBootstrap,
    uploadRepository: uploadStorage.uploadRepository,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    runtimeRef,
    ...sessionFoundation,
    ...sessionAuthority,
    ...specialistCatalog,
    notificationsLog: notifications.notificationsLog,
    taskNotifications: notifications.taskNotifications,
    headless,
    createResearchBrowserPage,
    modules,
    composition
  })
  const computeServices = composeComputeServices({
    applicationEvents,
    ...settingsBootstrap,
    ...backgroundResults,
    ...sessionFoundation,
    ...managedFiles,
    ...sessionAuthority,
    ...projectLifecycle,
    taskNotifications: notifications.taskNotifications
  })
  const guardedComputeHandlers = guardComputeHandlers(
    computeServices.computeIpcModule.handlers,
    projectAccessGate,
    {
      resolveSessionProjectId: (sessionId) =>
        sessionAuthority.sessionPersistenceCoordinator.sessionProjectId(sessionId),
      resolveJobProjectId: async (jobId) =>
        (await computeServices.computeIpcModule.jobRepository.get(jobId))?.project_id
    }
  )
  const guardedComputeServices = {
    ...computeServices,
    computeIpcModule: {
      ...computeServices.computeIpcModule,
      handlers: guardedComputeHandlers
    }
  }
  surfaceAdapters = beforeAcpAdapters
  const computeAdmission = await composeComputeAdmission({
    ...storageStartup,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    ...backgroundResults,
    ...sessionAuthority,
    ...projectLifecycle,
    ...guardedComputeServices,
    composition
  })
  const agentControls = composeAgentControls({
    ...settingsBootstrap,
    runtimeRef,
    ...specialistCatalog,
    ...specialistPackages,
    ...sessionSpecialists,
    ...agentCompletion,
    ...connectors,
    getRuntime: () => agentRuntime.runtime
  })
  const delegation = composeDelegation({
    ...settingsBootstrap,
    uploadRepository: uploadStorage.uploadRepository,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    runtimeRef,
    ...sessionFoundation,
    ...managedFiles,
    ...sessionAuthority,
    ...projectLifecycle,
    ...notebookRuntime,
    ...specialistCatalog,
    ...sessionSpecialists,
    ...connectors,
    ...computeAdmission,
    mainEntryPath
  })
  const notebookBridge = await composeNotebookBridge({
    ...settingsBootstrap,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    runtimeRef,
    ...sessionFoundation,
    ...sessionPackages,
    ...managedFiles,
    ...sessionAuthority,
    ...projectLifecycle,
    ...notebookRuntime,
    ...specialistCatalog,
    ...researchCatalog,
    ...agentCompletion,
    ...connectors,
    ...computeAdmission,
    ...agentControls,
    ...delegation,
    modules,
    composition
  })
  surfaceAdapters.push(
    createConnectorApprovalElectronSurface(
      connectors.approvalBroker,
      connectors.credentialRequestBroker,
      connectors.skillImportApprovalBroker
    )
  )
  const connectorRecovery = composeConnectorRecovery({
    ...settingsBootstrap,
    runtimeRef,
    ...sessionAuthority,
    ...researchCatalog,
    ...connectors,
    ...computeAdmission
  })
  const desktopUtilities = await composeDesktopUtilities({
    surfaceAdapters,
    ...uploadStorage,
    managedFiles,
    artifactProvenanceRepository: managedFiles.artifactProvenanceRepository,
    sessionAuthority,
    projectAccessGate,
    translate
  })
  const scheduledRunTracks = new Map<string, { token: number }>()
  const scheduledTasks = new ScheduledTaskService(
    new FileScheduledTaskRepository(resolveConfigRoot()),
    {
      resolveSessionGoal: async (projectId, sessionId) => {
        const session =
          await sessionAuthority.sessionPersistenceCoordinator.loadSessionForContinuation(
            projectId,
            sessionId
          )
        return sessionGoalContext(session.goal)
      },
      onRunFailed: (failure) => notifications.taskNotifications.notifyScheduledTaskFailure(failure),
      onRunSession: ({ phase, sessionId }) => {
        if (phase === 'started') {
          if (!scheduledRunTracks.has(sessionId)) {
            scheduledRunTracks.set(
              sessionId,
              notifications.taskNotifications.trackExternalRun(sessionId)
            )
          }
          return
        }
        const tracked = scheduledRunTracks.get(sessionId)
        if (!tracked) return
        notifications.taskNotifications.untrackPrompt(sessionId, tracked)
        scheduledRunTracks.delete(sessionId)
      }
    }
  )
  const agentRuntime = await composeAgentRuntime({
    ...settingsBootstrap,
    ...storageStartup,
    uploadRepository: uploadStorage.uploadRepository,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    ...sessionFoundation,
    ...managedFiles,
    ...sessionAuthority,
    ...documentReading,
    ...projectLifecycle,
    backendTeardownOwnedByCoordinator,
    ...notebookRuntime,
    ...specialistCatalog,
    ...researchCatalog,
    taskNotifications: notifications.taskNotifications,
    ...connectors,
    ...guardedComputeServices,
    ...computeAdmission,
    ...delegation,
    ...notebookBridge,
    ...connectorRecovery,
    mainEntryPath,
    resolveProjectCaseId: (projectId) =>
      somaCaseProjectResolverRef.current?.(projectId) ?? Promise.resolve(undefined),
    scheduledTasks,
    modules
  })
  surfaceAdapters = afterAcpAdapters
  await composeAgentActivation({
    settingsBootstrap,
    runtimeRef,
    backgroundResults,
    sessionFoundation,
    sessionAuthority,
    sessionSpecialists,
    agentRuntime,
    modules,
    composition
  })
  const sideChat = await composeSideChat({
    ...settingsBootstrap,
    ...sessionFoundation,
    ...sessionAuthority,
    ...projectLifecycle,
    ...notebookRuntime,
    ...delegation,
    ...agentRuntime,
    modules,
    composition
  })
  await composeComputeRecovery({
    ...backgroundResults,
    ...sessionProjection,
    ...guardedComputeServices,
    ...computeAdmission,
    notificationInbox: storageStartup.notificationInbox,
    translate,
    modules,
    composition
  })
  // Reverse disposal must cancel journal writes before draining Compute tasks that can
  // be waiting for the same database lock. The journal owner is lazy until commands open.
  await modules.add(researchCatalog.journalAttributes, (owner) => ({
    name: 'literature-journal-attributes',
    capability: owner,
    dispose: () => owner.dispose(),
    disposeTimeoutMs: QUIT_SHUTDOWN_BUDGET_MS
  }))
  const sideChatCommands = await composeProjectRecovery({
    declareElectronAdapter,
    applicationEvents,
    ...sessionFoundation,
    ...sessionAuthority,
    ...projectLifecycle,
    ...computeAdmission,
    ...agentRuntime,
    ...sideChat,
    modules
  })
  const agentWorkflows = await composeAgentWorkflows({
    ...settingsBootstrap,
    ...sessionFoundation,
    ...managedFiles,
    ...sessionAuthority,
    ...projectLifecycle,
    ...specialistCatalog,
    ...sessionSpecialists,
    ...agentCompletion,
    taskNotifications: notifications.taskNotifications,
    projectAccessGate,
    ...delegation,
    ...agentRuntime,
    ...sideChat,
    modules
  })
  const handoff = await composeHandoff({
    loadSessionSummaries: () => sessionFoundation.sessionRepository.loadSessionSummaries(),
    declareElectronAdapter,
    webSessionPersistenceFlush,
    ...settingsBootstrap,
    ...sessionPackages,
    ...sessionAuthority,
    ...notebookRuntime,
    ...agentRuntime,
    ...sideChat,
    translate,
    confirmRendererDurability,
    notifyRendererDurabilityAborted,
    modules
  })
  const settingsEffects = await composeSettingsEffects({
    surfaceAdapters,
    declareElectronAdapter,
    ...settingsBootstrap,
    ...backgroundResults,
    ...sessionFoundation,
    ...sessionPackages,
    ...sessionAuthority,
    ...projectLifecycle,
    ...notebookRuntime,
    ...researchCatalog,
    ...connectors,
    ...agentRuntime,
    ...sideChat,
    translate,
    onAppIconVariantChanged,
    listAppIconPreviews,
    projectAccessGate,
    modules
  })
  const sessionSurfaces = await composeSessionSurfaces({
    reportMarketplaceProgress,
    surfaceAdapters,
    applicationEvents,
    ...settingsBootstrap,
    ...sessionAuthority,
    ...projectLifecycle,
    ...sessionProjection,
    ...specialistCatalog,
    ...specialistPackages,
    ...sessionSpecialists,
    ...computeAdmission,
    ...agentRuntime,
    translate,
    resolveProjectCaseId: (projectId) =>
      somaCaseProjectResolverRef.current?.(projectId) ?? Promise.resolve(undefined),
    modules,
    composition
  })
  const guardedSessionPersistenceHandlers = guardSessionPersistenceHandlers(
    sessionSurfaces.sessionPersistenceHandlers,
    projectAccessGate
  )
  const notebookSurfaces = await composeNotebookSurfaces({
    modules,
    reportOfficePreviewState,
    surfaceAdapters,
    declareElectronAdapter,
    settingsBootstrap,
    backgroundResults,
    managedFiles,
    notebookRuntime,
    projectAccessGate,
    managedPreviewProtocol,
    composition
  })
  const storageHandoff = composeStorageHandoff({
    declareElectronAdapter,
    webSessionPersistenceFlush,
    ...settingsBootstrap,
    ...storageStartup,
    ...sessionPackages,
    ...sessionAuthority,
    ...notebookRuntime,
    ...agentRuntime,
    ...sideChat,
    ...handoff,
    notifyRendererDurabilityAborted
  })
  const artifactSurfaces = composeArtifactSurfaces({
    reportReproducibilityCheck,
    surfaceAdapters,
    declareElectronAdapter,
    ...storageStartup,
    managedFileVersionService: uploadStorage.managedFileVersionService,
    ...backgroundResults,
    ...sessionFoundation,
    ...managedFiles,
    ...sessionAuthority,
    ...documentReading,
    ...projectLifecycle,
    ...sessionProjection,
    ...notebookRuntime,
    ...delegation,
    ...agentRuntime,
    ...agentWorkflows,
    ...sessionSurfaces,
    sessionPersistenceHandlers: guardedSessionPersistenceHandlers,
    translate,
    projectAccessGate
  })
  const sessionPackageSurfaces = composeSessionPackageSurfaces({
    declareElectronAdapter,
    applicationEvents,
    ...sessionFoundation,
    ...sessionPackages,
    ...sessionAuthority,
    ...projectLifecycle,
    ...agentRuntime,
    projectAccessGate,
    translate
  })
  surfaceAdapters.push(
    ...createCoreElectronSurfaces({
      permissionGrantProjection: settingsEffects.permissionGrantProjection,
      projectFiles: [
        sessionAuthority.projectFilesRepository,
        sessionAuthority.sessionPersistenceCoordinator,
        projectLifecycle.projectDeletionCoordinator,
        guardProjectFilesHandlers(projectLifecycle.projectFilesHandlers, projectAccessGate)
      ],
      managedFileVersionHandlers: guardManagedFileVersionHandlers(
        projectLifecycle.managedFileVersionHandlers,
        projectAccessGate
      ),
      localFsService: managedFiles.localFsService,
      previewStateRepository: guardPreviewStateRepository(
        sessionPackages.previewStateRepository,
        projectAccessGate
      )
    })
  )
  // Compute IPC handlers are registered earlier (before the notebook RPC server) so computeService
  // can be injected into the RPC server for the computeCall route. See above.
  // Wire the reviewer backend into the app lifecycle: installs ipcMainHandle('reviewer:run', ...)
  // and 'reviewer:get-for-session' so the renderer's fire-and-forget reviewer calls resolve to
  // real handlers instead of no-ops. Passing the already-constructed AcpRuntime so the reviewer
  // can spawn sessions under the same agent connection.
  const reviewerCommandOwner = await registerReviewerComposition(modules, {
    applicationEvents,
    modelRuntime: {
      appVersion: runtimeMetadata().version,
      isDataRootHandoffActive: () => isMigrationInProgress() || isMigrationPending(),
      captureModel: () => settingsBootstrap.settingsService.admitReviewerExecutionModel(),
      resolveTarget: (target, context) =>
        settingsBootstrap.settingsService.resolveExplicitAgentBackend(target, context)
    },
    options: {
      acpRuntime: agentRuntime.runtime,
      projectRuntime: sessionAuthority.reviewerProjectRuntime,
      admitSessionWork: (projectId, sessionId) =>
        projectLifecycle.archiveCoordinator.admitSessionWork(projectId, sessionId),
      withProjectAvailable: (projectId, operation) =>
        projectLifecycle.archiveCoordinator.withProjectAvailable(projectId, operation),
      projectAccess: projectAccessGate,
      resolveSessionProjectId: (sessionId) =>
        sessionAuthority.sessionPersistenceCoordinator.sessionProjectId(sessionId),
      mcpEntryPath: mainEntryPath,
      managedFileVersions: uploadStorage.managedFileVersionService,
      artifactCatalog: sessionAuthority.projectFilesRepository,
      artifactProvenanceRepository: managedFiles.artifactProvenanceRepository,
      resolveSessionAgentTarget: settingsBootstrap.resolveSessionAgentTarget,
      sessionReader: {
        loadSession: (projectId, sessionId) =>
          sessionAuthority.sessionPersistenceCoordinator.readSessionSnapshot(projectId, sessionId),
        findSessionById: async (sessionId) => {
          const projectId =
            await sessionAuthority.sessionPersistenceCoordinator.sessionProjectId(sessionId)
          if (!projectId) return undefined
          return sessionAuthority.sessionPersistenceCoordinator.readSessionSnapshot(
            projectId,
            sessionId
          )
        }
      },
      saveSessionAgentConfiguration: (session, configuration) =>
        sessionAuthority.sessionPersistenceCoordinator.saveSession({
          ...session,
          agentConfiguration: configuration
        }),
      withSessionMutation: (projectId, sessionId, mutation) =>
        sessionAuthority.sessionPersistenceCoordinator.runSessionMutation(
          projectId,
          sessionId,
          mutation
        ),
      recordUsage: sessionFoundation.recordAuxiliaryUsage
    },
    previewResources: managedFiles.previewResources,
    runtimeShutdownOwner: handoff.reviewerModelRuntimeShutdown,
    declareElectronAdapter
  })
  sessionAuthority.reviewerCommandOwnerRef.current = reviewerCommandOwner
  const commandDependencies = composeCommandDependencies({
    localeOwner,
    reportUploadProgress,
    sideChatCommands,
    applicationEvents,
    settingsBootstrap,
    storageStartup,
    ...uploadStorage,
    runtimeRef,
    sessionFoundation,
    sessionPackages,
    managedFiles,
    sessionAuthority,
    documentReading,
    projectLifecycle,
    notebookRuntime,
    researchCatalog,
    ...notifications,
    connectors,
    computeServices: guardedComputeServices,
    computeAdmission,
    delegation,
    ...desktopUtilities,
    agentRuntime,
    agentCompletion,
    agentWorkflows,
    handoff,
    settingsEffects,
    sessionSurfaces,
    ...notebookSurfaces,
    storageHandoff,
    artifactSurfaces,
    sessionPackageSurfaces,
    reviewerCommandOwner,
    listAppIconPreviews,
    projectAccessGate,
    scheduledTasks
  })
  somaCaseProjectResolverRef.current = commandDependencies.resolveProjectCaseId
  try {
    await commandDependencies.sweepLegacyCaseCache()
  } catch (error) {
    createLogger('soma:case-cache').warn(
      'legacy case package cache sweep failed',
      diagnosticErrorFields(error)
    )
  }
  try {
    await commandDependencies.sweepOrphanedCaseImportStaging()
  } catch (error) {
    createLogger('soma:case-import').warn(
      'orphaned case import staging sweep failed',
      diagnosticErrorFields(error)
    )
  }
  try {
    await sweepOrphanedSessionPackageStaging()
  } catch (error) {
    createLogger('session-package:staging').warn(
      'orphaned Session package staging sweep failed',
      diagnosticErrorFields(error)
    )
  }
  await composeBackendLifecycle({
    settingsBootstrap,
    managedFiles,
    sessionAuthority,
    backendTeardownOwnedByCoordinator,
    handoff,
    modules
  })
  const applicationCommandComposition = await registerApplicationCommandComposition({
    modules,
    dependencies: commandDependencies.applicationCommandDependencies,
    declareElectronAdapter
  })
  if (somaReleaseFeatures.scheduledTasks) {
    await modules.add(
      {
        commands: applicationCommandComposition.task,
        agent: agentWorkflows.taskAgent,
        controls: {
          specialists: {
            resolve: (reference: string) =>
              specialistCatalog.specialistService.resolveRunnableByReference(reference)
          },
          runAdmission: {
            evaluate: (input: RunAdmissionInput) =>
              evaluateRunSkillAdmission(
                specialistCatalog.specialistService,
                settingsBootstrap.settingsService,
                input
              )
          }
        },
        computePreferences: computeAdmission.sessionEnabledComputeHostsOwner,
        applicationEvents,
        scheduledTasks
      },
      async (dependencies) => {
        const taskApi = new HeadlessTaskApi(
          {
            commands: dependencies.commands,
            agent: dependencies.agent,
            controls: dependencies.controls,
            computePreferences: dependencies.computePreferences,
            detectActiveSessions: () =>
              detectActiveSessions({
                runtime: {
                  getActivePromptSessions: () =>
                    agentRuntime.runtime.getQuitBlockingPromptSessions()
                },
                sideChat: { getActivePromptSessions: sessionAuthority.getActiveSideChatSessions },
                delegated: {
                  getActiveDelegatedSessions: sessionAuthority.getActiveDelegatedSessions
                },
                notebook: notebookRuntime.notebookLifecycle
              })
          },
          {
            runJournal: new FileTaskRunJournal(resolveConfigRoot(), 'scheduled-task-runs.json'),
            subscribeEvents: (listener) =>
              dependencies.applicationEvents.subscribe((event) => {
                for (const runtimeEvent of projectTaskRuntimeEvents(event)) listener(runtimeEvent)
              })
          }
        )
        try {
          await taskApi.initialize()
          await dependencies.scheduledTasks.initialize({
            startRun: (request) => taskApi.startRun(request),
            waitForRun: (runId) => taskApi.waitForRun(runId),
            cancelRun: (runId) => taskApi.cancelRun(runId),
            ...createScheduledNotebookExecutor(notebookRuntime.notebookService, resolveDataRoot())
          })
        } catch (error) {
          await taskApi.dispose().catch(() => undefined)
          throw error
        }
        return {
          name: 'scheduled-tasks',
          capability: dependencies.scheduledTasks,
          dispose: async () => {
            await dependencies.scheduledTasks.dispose()
            await taskApi.dispose()
          }
        }
      }
    )
  }
  composition.phase('commands')
  let quitPreparationGeneration = 0

  return {
    fetchPreview: createManagedPreviewProtocolHandler(managedFiles.previewResources),
    openSessionPackageFile: (path) => {
      if (path === null) sessionPackageSurfaces.sessionPackageDesktop.reportOpenOverflow()
      else sessionPackageSurfaces.sessionPackageDesktop.enqueueFile(path)
    },
    applicationCommands: {
      localWeb: applicationCommandComposition.localWeb,
      remoteWeb: applicationCommandComposition.remoteWeb,
      task: applicationCommandComposition.task,
      desktop: applicationCommandComposition.desktop
    },
    applicationEvents,
    permissionApprovalPresence,
    bindRemoteAccess: applicationCommandComposition.bindRemoteAccess,
    taskNotifications: notifications.taskNotifications,
    notificationInbox: storageStartup.notificationInbox,
    settingsService: settingsBootstrap.settingsService,
    commitClosePreference: async (preference) => {
      await settingsBootstrap.settingsSnapshotCommits.currentSnapshotAfter(
        settingsBootstrap.settingsService.setClosePreference(preference)
      )
    },
    taskAgent: agentWorkflows.taskAgent,
    taskControls: {
      specialists: {
        resolve: (reference) =>
          specialistCatalog.specialistService.resolveRunnableByReference(reference)
      },
      runAdmission: {
        evaluate: (input: RunAdmissionInput) =>
          evaluateRunSkillAdmission(
            specialistCatalog.specialistService,
            settingsBootstrap.settingsService,
            input
          )
      }
    },
    computePreferences: computeAdmission.sessionEnabledComputeHostsOwner,
    sessionDeletionCapability: sessionAuthority.sessionPersistenceCoordinator,
    archiveCapability: projectLifecycle.archiveCoordinator,
    detectActiveSessions: () =>
      detectActiveSessions({
        runtime: {
          getActivePromptSessions: () => agentRuntime.runtime.getQuitBlockingPromptSessions()
        },
        sideChat: { getActivePromptSessions: sessionAuthority.getActiveSideChatSessions },
        delegated: { getActiveDelegatedSessions: sessionAuthority.getActiveDelegatedSessions },
        notebook: notebookRuntime.notebookLifecycle
      }),
    listTrayNavigationSessions: () =>
      withDataRootWrite(async () => {
        let summaries: SessionSummary[]
        try {
          summaries = await sessionFoundation.sessionRepository.loadSessionSummaries()
        } catch (error) {
          if (!(error instanceof Error) || error.message !== 'Session projection is not ready.')
            throw error
          await sessionProjection.ensureSessionProjection()
          summaries = await sessionFoundation.sessionRepository.loadSessionSummaries()
        }
        const allowedProjectIds = await projectAccessGate.filterProjectIds(
          summaries.map(({ projectId }) => projectId)
        )
        summaries = summaries.filter(({ projectId }) => allowedProjectIds.has(projectId))
        const projects = await sessionPackages.projectRepository.list()
        const projectsById = new Map(
          projects
            .filter((project) => project.archivedAt === undefined)
            .map((project) => [project.id, project])
        )
        return summaries.flatMap((summary) => {
          const project = projectsById.get(summary.projectId)
          if (!project || summary.archivedAt !== undefined) return []
          return [
            {
              id: summary.id,
              title: summary.title,
              projectName: project.name,
              updatedAt: summary.updatedAt,
              presentedStatus: summary.presentedStatus,
              pinned: summary.pinned === true
            }
          ]
        })
      }),
    prepareDesktopUpdate: handoff.prepareDesktopUpdate,
    inspectDesktopUpdate: handoff.inspectDesktopUpdate,
    abortDesktopUpdate: handoff.abortDesktopUpdate,
    hasActivePackageTransfer: () =>
      sessionPackageSurfaces.sessionPackageDesktop.hasActiveTransfer(),
    hasActiveReviewerWork: () =>
      handoff.reviewerModelRuntimeShutdown.current?.hasActiveWork() ?? false,
    getActiveSettingsInstallId: () => settingsBootstrap.settingsService.getActiveInstallId(),
    holdSettingsInstallAdmission: () => settingsBootstrap.settingsService.holdInstallAdmission(),
    prepareForQuit: async () => {
      quitPreparationGeneration += 1
      const outcome = await agentRuntime.runtime.prepareForQuit()
      if (outcome !== 'completed') return outcome
      return handoff.shutdownCoordinator.runForQuitPreparation()
    },
    abortQuitPreparation: () => {
      try {
        agentRuntime.runtime.abortQuitPreparation()
      } finally {
        const generation = quitPreparationGeneration
        const resume = (): void => {
          if (generation === quitPreparationGeneration)
            sideChat.sideChatRuntime.resumeAfterHandoff()
        }
        if (hasPendingLifecycleSettlement()) void waitForLifecycleSettlement().then(resume)
        else resume()
      }
    },
    electronAdapters: {
      beforeCompute: beforeComputeAdapters,
      compute: {
        handlers: guardedComputeHandlers,
        enabledHosts: computeAdmission.sessionEnabledComputeHostsOwner
      },
      beforeAcp: beforeAcpAdapters,
      acp: {
        runtime: agentRuntime.runtime,
        workflows: agentWorkflows.acpHandlerWorkflows,
        sessionAdmission: {
          withSessionAvailableById: (sessionId, operation) =>
            acpSessionAvailability.withSessionAvailableById(sessionId, operation),
          assertSessionProjectAccess: async (sessionId, expectedProjectId) => {
            const projectId =
              (await sessionAuthority.sessionPersistenceCoordinator.sessionProjectId(sessionId)) ??
              agentRuntime.runtime.liveSessionProjectId(sessionId)
            if (!projectId) {
              throw new Error('Cannot use a Session whose Project owner is unavailable.')
            }
            if (expectedProjectId && expectedProjectId !== projectId) {
              throw new Error('Session does not belong to the requested Project.')
            }
            await projectAccessGate.assertProjectAccess(projectId)
          }
        },
        resolveMemoryEnabled: async ({ sessionId }) => {
          const projectId =
            await sessionAuthority.sessionPersistenceCoordinator.sessionProjectId(sessionId)
          if (!projectId) return undefined
          const session = await sessionFoundation.sessionRepository.loadSession(
            projectId,
            sessionId
          )
          return session ? session.memoryEnabled !== false : undefined
        }
      },
      afterAcp: afterAcpAdapters
    }
  }
}

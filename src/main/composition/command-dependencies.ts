import { createSessionRecoveryFolderCommand } from '../session-persistence/ipc'
import { createCompletionHandoffCommands } from '../agents/completion-handoff-ipc'
import type { composeAgentCompletion } from './agent-completion'
import type { UploadTransferProgress } from '../../shared/uploads'
import { LIFECYCLE_CHANNELS } from '../../shared/lifecycle-events'
import type { LocalePreferenceOwner } from '../locale/owner'
import { createNetworkCommandOwner } from '../network-ipc'
import { join, resolve as resolvePath } from 'node:path'
import type { SideChatCommandOwner } from '../side-chat/command-owner'
import { desktopFileInteraction, desktopShellInteraction } from '../desktop-interaction'
import { SessionReadingOwner } from '../session-replay/session-reading'
import type { createDefaultUploadRepository } from '../uploads/ipc'
import type { ApplicationEvents } from '../application-events'
import { SessionReplayRepository } from '../session-replay/repository'
import { SessionReplayService } from '../session-replay/service'
import { getProjectDbClient } from '../projects/prisma-client'
import { resolveConfigRoot } from '../storage-root'
import { createAcpRuntime } from '../acp/runtime-composition'
import { type ApplicationCommandCompositionDependencies } from '../application-command-composition'
import type { ScheduledTaskCommandOwner } from '../scheduled-tasks/application-commands'
import { createCliCommandOwner } from '../cli-install/ipc'
import { createGithubCommandOwner } from '../github-ipc'
import { createLiteratureCommandOwner } from '../literature/command-owner'
import { createLogger, diagnosticErrorFields, errorLogFields } from '@aipoch/diagnostics/node'
import { createLogsCommandOwner } from '../logs-ipc'
import { ManagedFileVersionService } from '../managed-file-versions/service'
import { createRuntimeWorkflows } from '../notebook/runtime-workflows'
import { TaskNotificationService } from '../notifications/task-notifications'
import { broadcastToRenderers } from '../renderer-broadcast'
import { runtimeMetadataIfConfigured } from '../runtime-metadata'
import { linkPdfContextWithCapability } from '../session-persistence/pdf-context-link-workflow'
import { SETTINGS_INSTALL_LOG_CHANNEL } from '../settings/ipc'
import { withDataRootWrite } from '../storage/migration-state'
import type { composeAgentWorkflows } from './agent-completion'
import type { composeAgentRuntime } from './agent-runtime'
import type { composeArtifactSurfaces } from './artifact-surfaces'
import type { composeComputeAdmission, composeComputeServices } from './compute'
import type { composeConnectors } from './connectors'
import type { composeDelegation } from './delegation'
import type { composeDocumentReading } from './document-reading'
import type { composeHandoff, composeStorageHandoff } from './handoff'
import type { composeManagedFiles } from './managed-files'
import { registerNotebookEnvironmentComposition } from './notebook-environment'
import type { composeNotebookRuntime } from './notebook-runtime'
import type { composeProjectLifecycle } from './project-lifecycle'
import type { composeResearchCatalog } from './research-catalog'
import { registerReviewerComposition } from './reviewer'
import type { composeSessionAuthority } from './session-authority'
import type { composeSessionFoundation } from './session-foundation'
import type { composeSessionPackageSurfaces, composeSessionPackages } from './session-packages'
import type { composeSessionSurfaces } from './session-surfaces'
import type { composeSettingsBootstrap } from './settings-bootstrap'
import type { composeSettingsEffects } from './settings-effects'
import type { composeStorageStartup } from './storage-startup'
import { SomaCaseCatalog } from '../soma-cases/case-catalog'
import { resolveSomaCaseCatalogRoot } from '../soma-cases/case-catalog-root'
import { SomaCaseStoreCatalog } from '../soma-cases/case-store-catalog'
import { SomaCaseExporter } from '../soma-cases/case-export'
import { SomaCaseInspection } from '../soma-cases/case-inspection'
import { SomaCaseRunner } from '../soma-cases/case-runner'
import { sweepSomaCaseImportStaging } from '../soma-cases/case-archive'
import {
  createSomaCasePackageTrustResolver,
  loadSomaCasePackageTrustAnchors,
  resolveSomaCasePackageAllowedOrigins,
  SomaCasePackageDelivery
} from '../soma-cases/case-package-delivery'
import {
  buildSomaProjectResourceLock,
  createSomaProjectResourceLockRefresher
} from '../soma-cases/resource-lock-builder'
import {
  assertSomaProjectResourceLockPresent,
  inspectSomaProjectResources,
  SOMA_PROJECTS_DIR
} from '../soma-cases/project-resources'
import { toUnpackedAsarPath } from '../skills/resource-path'
import { getConnectorTools } from '../connectors/registry'
import { SomaOpsClient } from '../soma-commerce/ops-client'
import { SomaCommerceDeviceIdentity } from '../soma-commerce/device-identity'
import { SomaResourceCatalogCache } from '../soma-commerce/resource-catalog-cache'
import { SomaCommerceService } from '../soma-commerce/service'
import type { SomaResourceLock } from '../../shared/soma-resource-lock'
import type { ProjectHandlers } from '../projects/ipc'
import {
  guardPreviewStateRepository,
  guardProjectFilesHandlers,
  guardProjectHandlers,
  assertNotebookInputPreviewAccess,
  guardManagedFileVersionHandlers,
  guardNotebookCommandWorkflows,
  guardProjectSessionAvailability,
  guardSessionPersistenceHandlers,
  SomaCaseProjectAccessPolicy,
  type SomaCaseProjectAccessGate
} from '../soma-cases/project-access-policy'

export function composeCommandDependencies({
  localeOwner,
  reportUploadProgress,
  sideChatCommands,
  applicationEvents,
  settingsBootstrap,
  storageStartup,
  managedFileVersionService,
  runtimeRef,
  sessionFoundation,
  sessionPackages,
  managedFiles,
  sessionAuthority,
  documentReading,
  projectLifecycle,
  notebookRuntime,
  researchCatalog,
  taskNotifications,
  notificationDelivery,
  connectors,
  computeServices,
  computeAdmission,
  delegation,
  officePreviewCommands,
  fileSaveCommands,
  cliCommandOwner,
  githubCommandOwner,
  logsCommandOwner,
  agentRuntime,
  agentCompletion,
  agentWorkflows,
  handoff,
  settingsEffects,
  sessionSurfaces,
  runtimeWorkflows,
  notebookEnvironmentLifecycle,
  storageHandoff,
  artifactSurfaces,
  sessionPackageSurfaces,
  reviewerCommandOwner,
  listAppIconPreviews,
  projectAccessGate,
  scheduledTasks
}: {
  reportUploadProgress: ((clientId: string, progress: UploadTransferProgress) => void) | undefined
  localeOwner: LocalePreferenceOwner
  sideChatCommands: SideChatCommandOwner
  applicationEvents: ApplicationEvents
  settingsBootstrap: Awaited<ReturnType<typeof composeSettingsBootstrap>>
  storageStartup: Awaited<ReturnType<typeof composeStorageStartup>>
  managedFileVersionService: ManagedFileVersionService
  uploadRepository: ReturnType<typeof createDefaultUploadRepository>
  runtimeRef: { current: ReturnType<typeof createAcpRuntime> | undefined }
  sessionFoundation: Awaited<ReturnType<typeof composeSessionFoundation>>
  sessionPackages: Awaited<ReturnType<typeof composeSessionPackages>>
  managedFiles: ReturnType<typeof composeManagedFiles>
  sessionAuthority: Awaited<ReturnType<typeof composeSessionAuthority>>
  documentReading: Awaited<ReturnType<typeof composeDocumentReading>>
  projectLifecycle: ReturnType<typeof composeProjectLifecycle>
  notebookRuntime: Awaited<ReturnType<typeof composeNotebookRuntime>>
  researchCatalog: Awaited<ReturnType<typeof composeResearchCatalog>>
  taskNotifications: TaskNotificationService
  notificationDelivery: import('../notifications/desktop-delivery').DesktopNotificationDelivery
  connectors: Awaited<ReturnType<typeof composeConnectors>>
  computeServices: ReturnType<typeof composeComputeServices>
  computeAdmission: Awaited<ReturnType<typeof composeComputeAdmission>>
  delegation: ReturnType<typeof composeDelegation>
  officePreviewCommands: import('../office-preview/application-commands').OfficePreviewCommands
  fileSaveCommands: import('../file-save').FileSaveCommands
  cliCommandOwner: ReturnType<typeof createCliCommandOwner>
  githubCommandOwner: ReturnType<typeof createGithubCommandOwner>
  logsCommandOwner: ReturnType<typeof createLogsCommandOwner>
  agentRuntime: Awaited<ReturnType<typeof composeAgentRuntime>>
  agentCompletion: Awaited<ReturnType<typeof composeAgentCompletion>>
  agentWorkflows: Awaited<ReturnType<typeof composeAgentWorkflows>>
  handoff: Awaited<ReturnType<typeof composeHandoff>>
  settingsEffects: Awaited<ReturnType<typeof composeSettingsEffects>>
  sessionSurfaces: Awaited<ReturnType<typeof composeSessionSurfaces>>
  runtimeWorkflows: ReturnType<typeof createRuntimeWorkflows>
  notebookEnvironmentLifecycle: Awaited<ReturnType<typeof registerNotebookEnvironmentComposition>>
  storageHandoff: ReturnType<typeof composeStorageHandoff>
  artifactSurfaces: ReturnType<typeof composeArtifactSurfaces>
  sessionPackageSurfaces: ReturnType<typeof composeSessionPackageSurfaces>
  reviewerCommandOwner: Awaited<ReturnType<typeof registerReviewerComposition>>
  listAppIconPreviews: (() => import('../../shared/settings').AppIconPreview[]) | undefined
  projectAccessGate: SomaCaseProjectAccessGate
  scheduledTasks: ScheduledTaskCommandOwner
}): {
  applicationCommandDependencies: ApplicationCommandCompositionDependencies
  resolveProjectCaseId: (projectId: string) => Promise<string | undefined>
  sweepLegacyCaseCache: () => Promise<void>
  sweepOrphanedCaseImportStaging: () => Promise<number>
} {
  const acpSessionAvailability = guardProjectSessionAvailability(
    projectLifecycle.archiveCoordinator,
    projectAccessGate
  )
  const sessionReplay = new SessionReplayService(
    new SessionReplayRepository(() => getProjectDbClient(resolveConfigRoot())),
    {
      read: (projectId, sessionId) =>
        sessionFoundation.sessionRepository.loadSessionWithDiagnostics(projectId, sessionId, {
          mode: 'read-only',
          preserveRuntimeState: true
        })
    },
    withDataRootWrite,
    new SessionReadingOwner(
      new SessionReplayRepository(() => getProjectDbClient(resolveConfigRoot())),
      sessionAuthority.sessionPersistenceCoordinator
    ),
    projectAccessGate
  )
  const openRecoveryFolder = createSessionRecoveryFolderCommand(sessionFoundation.sessionRepository)
  const runtimeMetadata = runtimeMetadataIfConfigured()
  const caseResourcesPath = runtimeMetadata
    ? toUnpackedAsarPath(join(runtimeMetadata.applicationPath, 'resources'))
    : resolvePath(process.cwd(), 'resources')
  const somaCasePackageTrust = createSomaCasePackageTrustResolver(
    loadSomaCasePackageTrustAnchors({
      builtinTrustFile: join(caseResourcesPath, 'case-package-trust.json')
    })
  )
  const somaCaseCompatibility = {
    somaVersion: runtimeMetadata?.version ?? process.env.npm_package_version ?? '0.0.0',
    platform: process.platform
  } as const
  const buildAvailableProjectResourceLock = async (): Promise<SomaResourceLock> => {
    const [skills, hostSkills, connectorSnapshot] = await Promise.all([
      settingsBootstrap.settingsService.listSkills(),
      settingsBootstrap.settingsService.listHostSkills(),
      settingsBootstrap.settingsService.listConnectors()
    ])
    return buildSomaProjectResourceLock({
      skills,
      hostSkills,
      connectors: connectorSnapshot.connectors,
      getConnectorTools
    })
  }
  const somaCaseCatalog = new SomaCaseCatalog({
    catalogRoot: resolveSomaCaseCatalogRoot({
      resourcesRoot: caseResourcesPath,
      packaged: runtimeMetadata?.packaged ?? false,
      environment: process.env
    }),
    dataRoot: projectLifecycle.dataRoot,
    snapshotRevalidateMs: 30_000,
    ...somaCaseCompatibility,
    projectRepository: projectLifecycle.projectRepository,
    prepareProjectResources: async (projectId: string) => {
      // Import must preserve the author lock even when this workstation has not installed every
      // required skill or Connector yet. The workbench performs the compatible-resource preflight
      // before any run, and the runner keeps its own hard runtime check.
      await assertSomaProjectResourceLockPresent(projectLifecycle.dataRoot, projectId)
    }
  })
  const resolveProjectCaseId = async (projectId: string): Promise<string | undefined> =>
    (await somaCaseCatalog.getImportedProjectReceipt(projectId))?.caseId
  const somaCaseRunner = new SomaCaseRunner({
    dataRoot: projectLifecycle.dataRoot,
    ...somaCaseCompatibility,
    getAvailableResources: buildAvailableProjectResourceLock
  })
  const somaCaseInspection = new SomaCaseInspection({ dataRoot: projectLifecycle.dataRoot })
  const somaCaseExporter = new SomaCaseExporter({ dataRoot: projectLifecycle.dataRoot })
  const somaCommerce = new SomaCommerceService(
    new SomaOpsClient(process.env.SOMA_OPS_URL?.trim() || 'https://soma.restin.top'),
    settingsBootstrap.somaCommerceSessionStore,
    true,
    new SomaCommerceDeviceIdentity(resolveConfigRoot()),
    runtimeMetadata?.version ?? process.env.npm_package_version ?? '0.0.0',
    new SomaResourceCatalogCache(resolveConfigRoot())
  )
  const somaCasePackageDelivery = new SomaCasePackageDelivery({
    cacheRoot: join(projectLifecycle.dataRoot, 'case-packages'),
    dataRoot: projectLifecycle.dataRoot,
    ...somaCaseCompatibility,
    projectRepository: projectLifecycle.projectRepository,
    prepareProjectResources: async (projectId: string) => {
      await assertSomaProjectResourceLockPresent(projectLifecycle.dataRoot, projectId)
    },
    findImportedProject: (caseId, version, entitlementAccountId) =>
      somaCaseCatalog.findImportedProject(caseId, version, entitlementAccountId),
    getCurrentAccountId: () => somaCommerce.getCurrentAccountId(),
    resolveTrust: somaCasePackageTrust,
    getDownloadAuthorization: () => somaCommerce.getCaseDownloadAuthorization(),
    getDownloadCapability: (product) =>
      somaCommerce.getCaseDownloadCapability(product.caseId, product.version),
    allowedOrigins: resolveSomaCasePackageAllowedOrigins(),
    reportProgress: (progress) => applicationEvents.publish('soma-cases:package-progress', progress)
  })
  const somaCaseStoreCatalog = new SomaCaseStoreCatalog({
    local: somaCaseCatalog,
    remote: somaCasePackageDelivery,
    commerce: {
      getCaseAccess: (caseId, version) => somaCommerce.getCaseAccess(caseId, version),
      getCurrentAccountId: () => somaCommerce.getCurrentAccountId(),
      listCaseDeliveryEntitlements: () => somaCommerce.listCaseDeliveryEntitlements(),
      listCaseProducts: () => somaCommerce.listCaseProducts()
    }
  })
  const somaCaseProjectAccessPolicy = new SomaCaseProjectAccessPolicy({
    inspectImportedProjectReceipt: (projectId) =>
      somaCaseCatalog.inspectImportedProjectReceipt(projectId),
    getPricingEligibility: (caseId, version) =>
      somaCaseCatalog.getPricingEligibility(caseId, version),
    commerce: {
      getCurrentAccountId: () => somaCommerce.getCurrentAccountId(),
      getCaseAccess: (caseId, version) => somaCommerce.getCaseAccess(caseId, version)
    }
  })
  const refreshProjectResourceLock = createSomaProjectResourceLockRefresher({
    dataRoot: projectLifecycle.dataRoot,
    listSkills: () => settingsBootstrap.settingsService.listSkills(),
    listHostSkills: () => settingsBootstrap.settingsService.listHostSkills(),
    listConnectors: async () =>
      (await settingsBootstrap.settingsService.listConnectors()).connectors,
    getConnectorTools
  })
  const projectHandlersWithResourceRefresh: ProjectHandlers = {
    ...projectLifecycle.projectHandlers,
    refreshResourceLock: async (request) =>
      projectLifecycle.archiveCoordinator.withIdleProject(request.id, async () =>
        refreshProjectResourceLock(request.id, {
          mode: request.mode,
          backupName: request.backupName
        })
      )
  }
  const guardedProjectHandlers = guardProjectHandlers(
    projectHandlersWithResourceRefresh,
    projectAccessGate
  )
  const guardedProjectFilesHandlers = guardProjectFilesHandlers(
    projectLifecycle.projectFilesHandlers,
    projectAccessGate
  )
  const guardedPreviewStateRepository = guardPreviewStateRepository(
    sessionPackages.previewStateRepository,
    projectAccessGate
  )
  const guardedSessionPersistenceHandlers = guardSessionPersistenceHandlers(
    sessionSurfaces.sessionPersistenceHandlers,
    projectAccessGate
  )
  const applicationCommandDependencies: ApplicationCommandCompositionDependencies = {
    somaCases: {
      catalog: somaCaseStoreCatalog,
      exporter: somaCaseExporter,
      inspection: somaCaseInspection,
      runner: somaCaseRunner,
      inspectResources: async (projectId) =>
        inspectSomaProjectResources(
          projectLifecycle.dataRoot,
          projectId,
          await buildAvailableProjectResourceLock()
        ),
      commerce: {
        getCurrentAccountId: () => somaCommerce.getCurrentAccountId(),
        getCaseAccess: (caseId, version) => somaCommerce.getCaseAccess(caseId, version)
      },
      openPath: (path) => desktopShellInteraction().openPath(path),
      onProjectCreated: (project) =>
        applicationEvents.publish(LIFECYCLE_CHANNELS.projectCreated, project)
    },
    somaCommerce,
    sideChat: sideChatCommands,
    pdfTranslation: documentReading.pdfTranslationOwner,
    sessionReplay,
    specialist: sessionSurfaces.specialistApplicationOwner,
    bookmarks: documentReading.bookmarkService,
    pdfAnnotations: documentReading.pdfAnnotationService,
    acp: {
      runtime: agentRuntime.runtime,
      workflows: agentWorkflows.acpHandlerWorkflows,
      archiveAvailability: acpSessionAvailability,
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
      },
      respondDelegatedQuestion: (input) => {
        if (!delegation.delegatedWork.root.respondQuestion) {
          throw new Error('Delegated question response owner is unavailable.')
        }
        return delegation.delegatedWork.root.respondQuestion(input)
      }
    },
    notebook: {
      workflows: guardNotebookCommandWorkflows(notebookRuntime.notebookCommands, projectAccessGate),
      readInputPreview: async (request) => {
        await assertNotebookInputPreviewAccess(request.path, projectAccessGate)
        return sessionAuthority.notebookInputRegistry.readPreview(request)
      }
    },
    notebookEnvironment: notebookEnvironmentLifecycle,
    notebookRuntime: {
      workflows: runtimeWorkflows,
      pickInterpreter: async () => {
        const result = await desktopFileInteraction().chooseFiles({
          properties: ['openFile']
        })
        return result.filePaths[0] ?? null
      }
    },
    settingsCore: {
      runtime: settingsEffects.settingsWorkflows.runtime,
      service: settingsBootstrap.settingsService,
      appearance: settingsEffects.settingsWorkflows.appearance,
      localShell: settingsEffects.settingsWorkflows.localShell,
      snapshotCommits: settingsBootstrap.settingsSnapshotCommits,
      emitInstallEvent: (event) => broadcastToRenderers(SETTINGS_INSTALL_LOG_CHANNEL, event),
      emitEnvironmentCheckProgress: (event) =>
        applicationEvents.publish('settings:environment-check-progress', event),
      listAppIconPreviews
    },
    settingsIntegration: {
      files: settingsEffects.settingsFileCommands,
      skills: settingsEffects.settingsWorkflows.skills,
      connectors: settingsEffects.settingsWorkflows.connectors,
      snapshotCommits: settingsBootstrap.settingsSnapshotCommits,
      connectorApprovals: connectors.approvalBroker,
      connectorCredentials: connectors.credentialRequestBroker,
      skillImportApprovals: connectors.skillImportApprovalBroker
    },
    settingsRuntime: {
      workflows: settingsEffects.settingsWorkflows.runtime,
      snapshotCommits: settingsBootstrap.settingsSnapshotCommits
    },
    compute: {
      compute: computeServices.computeIpcModule.handlers,
      bookmarks: {
        get: (providerId) => settingsBootstrap.settingsService.getComputeBookmarks(providerId),
        set: (providerId, folders) =>
          settingsBootstrap.settingsService.setComputeBookmarks(providerId, folders)
      },
      enabledHosts: computeAdmission.sessionEnabledComputeHostsOwner,
      events: applicationEvents
    },
    permissionGrants: settingsEffects.permissionGrantProjection,
    tags: researchCatalog.tagService,
    literature: createLiteratureCommandOwner({
      journalAttributes: researchCatalog.journalAttributes,
      literatureCollector: researchCatalog.literatureCollector,
      literatureBatchJobs: researchCatalog.literatureBatchJobs,
      literatureCitationStyles: researchCatalog.literatureCitationStyles,
      literatureCitationFormatter: researchCatalog.literatureCitationFormatter,
      literatureReferenceResolver: researchCatalog.literatureReferenceResolver,
      literatureMetadataEnricher: researchCatalog.literatureMetadataEnricher,
      literatureFullTextFinder: researchCatalog.literatureFullTextFinder,
      literaturePublicationChecker: researchCatalog.literaturePublicationChecker,
      literatureRelatedFinder: researchCatalog.literatureRelatedFinder,
      artifactProvenanceRepository: managedFiles.artifactProvenanceRepository,
      managedFileVersionService,
      literatureCitationDocument: researchCatalog.literatureCitationDocument,
      literatureCatalog: researchCatalog.literatureCatalog,
      literaturePdfImporter: researchCatalog.literaturePdfImporter,
      contentRepository: managedFiles.contentRepository
    }),
    memory: {
      snapshot: () => researchCatalog.memoryService.snapshot(),
      setEnabled: async (request) => {
        const before = await researchCatalog.memoryService.isEnabled()
        const snapshot = await researchCatalog.memoryService.setEnabled(request)
        if (before !== snapshot.enabled) await agentRuntime.runtime.requestSkillsReload()
        return snapshot
      },
      createCategory: (request) => researchCatalog.memoryService.createCategory(request),
      updateCategory: (request) => researchCatalog.memoryService.updateCategory(request),
      deleteCategory: (request) => researchCatalog.memoryService.deleteCategory(request),
      createEntry: (request) => researchCatalog.memoryService.createEntry(request),
      updateEntry: (request) => researchCatalog.memoryService.updateEntry(request),
      deleteEntry: (request) => researchCatalog.memoryService.deleteEntry(request),
      clearAll: () => researchCatalog.memoryService.clearAll()
    },
    dataContent: {
      officePreviewCommands,
      fileSaveCommands,
      reproducibility: artifactSurfaces.reproducibilityCommands,
      managedFileVersions: guardManagedFileVersionHandlers(
        projectLifecycle.managedFileVersionHandlers,
        projectAccessGate
      ),
      runtimeWriter: artifactSurfaces.runtimeWriter,
      artifacts: artifactSurfaces.artifactHandlers,
      electron: {
        openRecoveryFolder: (invocation) => openRecoveryFolder(invocation.args[0]),
        inspectSessionDiagnostics: (invocation) =>
          sessionFoundation.sessionDiagnosticsDesktop.inspect(invocation.args[0]),
        exportSessionDiagnostics: (invocation) =>
          sessionFoundation.sessionDiagnosticsDesktop.export(invocation.args[0]),
        cancelSessionDiagnostics: (invocation) =>
          sessionFoundation.sessionDiagnosticsDesktop.cancel(invocation.args[0]),
        sessionPackageOperation: async (invocation) =>
          sessionPackageSurfaces.sessionPackageDesktop.respond(invocation.args[0]),
        forkSession: (invocation) =>
          sessionPackageSurfaces.sessionPackageDesktop.fork(
            invocation.args[0],
            invocation.callerContext.lifecycleClientId
          ),
        exportSessionPackage: (invocation) =>
          sessionPackageSurfaces.sessionPackageDesktop.export(
            invocation.args[0],
            invocation.callerContext.clientId
          ),
        importSessionPackage: (invocation) =>
          sessionPackageSurfaces.sessionPackageDesktop.import(
            invocation.callerContext.clientId,
            invocation.callerContext.lifecycleClientId,
            invocation.args[0],
            invocation.args[1]
          ),
        exportConversationFromInvokingWindow: (invocation) =>
          sessionPackageSurfaces.conversationExportService.exportConversation(
            invocation.args[0],
            invocation.callerContext.clientId
          ),
        stageLocalFileWithProgress: (invocation) => {
          if (!reportUploadProgress) throw new Error('Desktop upload progress is unavailable.')
          return projectLifecycle.uploadCommandOwner.stageLocalFile(invocation, {
            report: (progress) => {
              if (!invocation.callerLease.signal.aborted && invocation.callerLease.isCurrent())
                reportUploadProgress(invocation.callerContext.clientId, progress)
            }
          })
        }
      },
      events: applicationEvents,
      managedPreview: managedFiles.managedPreviewOwners,
      preview: {
        load: (request) => guardedPreviewStateRepository.get(request.projectId),
        save: (request) =>
          guardedPreviewStateRepository.save(
            request.projectId,
            request.state,
            request.expectedRevision
          ),
        delete: (request) => guardedPreviewStateRepository.delete(request.projectId)
      },
      projectFiles: guardedProjectFilesHandlers,
      projects: guardedProjectHandlers,
      sessions: {
        ...guardedSessionPersistenceHandlers,
        filterPdfContextCandidates: (request) =>
          documentReading.sessionPdfContextOwner.filterCandidates(request),
        linkPdfContext: (request) =>
          linkPdfContextWithCapability({
            read: () =>
              sessionAuthority.sessionPersistenceCoordinator.readSessionRuntimeContext(
                request.projectId,
                request.sessionId
              ),
            link: () => documentReading.sessionPdfContextOwner.linkWithResult(request),
            enable: () =>
              runtimeRef.current?.enableLiteratureContext(request.sessionId) ?? Promise.resolve(),
            rollback: (linked, previous) =>
              sessionAuthority.sessionPersistenceCoordinator
                .patchSessionRuntimeContext({
                  projectId: request.projectId,
                  sessionId: request.sessionId,
                  expectedRevision: linked.revision,
                  patch: { pdfContext: previous.pdfContext }
                })
                .then(() => undefined),
            onRollbackError: (error) => {
              documentReading.literatureContextLog.error('PDF context link rollback failed', {
                sessionId: request.sessionId,
                ...errorLogFields(error)
              })
            }
          }),
        unlinkPdfContext: async (request) => {
          const context = await documentReading.sessionPdfContextOwner.unlink(request)
          if ((context.pdfContext?.bindings.length ?? 0) === 0) {
            try {
              await runtimeRef.current?.disableLiteratureContext(request.sessionId)
            } catch (error) {
              documentReading.literatureContextLog.warn(
                'Literature capability disable failed after PDF unlink',
                {
                  sessionId: request.sessionId,
                  ...errorLogFields(error)
                }
              )
            }
          }
          return context
        },
        editDetails: (request) => sessionSurfaces.sessionDetailsOwner.edit(request),
        bindTaskSession: (request) =>
          sessionAuthority.sessionPersistenceCoordinator.bindTaskSession(request),
        admitTaskTurn: (request) =>
          sessionAuthority.sessionPersistenceCoordinator.admitTaskTurn(request),
        stageTaskCompletion: (request) =>
          sessionAuthority.sessionPersistenceCoordinator.stageTaskCompletion(request),
        settleTaskCompletion: (request) =>
          sessionAuthority.sessionPersistenceCoordinator.settleTaskCompletion(request),
        failTaskRun: (request) =>
          sessionAuthority.sessionPersistenceCoordinator.failTaskRun(request),
        updateSessionConfiguration: (session, expectedRevision) =>
          sessionAuthority.sessionPersistenceCoordinator.updateSessionConfiguration(
            session,
            expectedRevision
          ),
        saveSession: async (session, options, authority) => {
          const result = authority
            ? await guardedSessionPersistenceHandlers.saveSession(session, options, authority)
            : await guardedSessionPersistenceHandlers.saveSession(session, options)
          sessionSurfaces.sessionDetailsOwner.afterSessionSaved(result.session)
          // Wake outside save completion: delivery may need the caller's data-root write gate.
          void delegation.delegatedWork.root.wakeMessages?.(result.session.id).catch((error) => {
            createLogger('delegation:messages').warn(
              'message wake after Session activation failed',
              diagnosticErrorFields(error)
            )
          })
          return result
        },
        deleteSession: (request) => artifactSurfaces.sessionDeletionOwner.delete(request)
      },
      uploads: projectLifecycle.uploadCommandOwner,
      withDataRootWrite
    },
    scheduledTasks,
    host: {
      completionHandoff: createCompletionHandoffCommands(
        agentCompletion.completionHandoffLifecycle
      ),
      locale: localeOwner,
      network: createNetworkCommandOwner(),
      backgroundResults: settingsEffects.backgroundResultActivity,
      localModels: documentReading.localModels,
      pdfStructure: documentReading.pdfStructureReader,
      cli: cliCommandOwner,
      github: githubCommandOwner,
      localFs: managedFiles.localFsService,
      logs: logsCommandOwner,
      notifications: {
        getDesktopAvailability: () => notificationDelivery.getAvailability(),
        sendTest: () => notificationDelivery.sendTest(),
        getSnapshot: () => storageStartup.notificationInbox.getSnapshot(),
        markRead: (request) => storageStartup.notificationInbox.markRead(request.ids),
        markAllRead: (request) =>
          storageStartup.notificationInbox.markAllRead(request.throughSequence),
        markSessionCompletionsRead: (request) =>
          storageStartup.notificationInbox.markSessionCompletionsRead(request.sessionIds),
        peekPendingOpenSession: () => taskNotifications.peekPendingOpenSession(),
        takePendingOpenSession: (expectedToken) =>
          taskNotifications.takePendingOpenSession(expectedToken)
      },
      reviewer: reviewerCommandOwner,
      storage: storageHandoff.storageCommandOwner,
      update: handoff.updateCommandOwner
    }
  }
  projectAccessGate.bind(somaCaseProjectAccessPolicy)
  return {
    applicationCommandDependencies,
    resolveProjectCaseId,
    sweepLegacyCaseCache: () => somaCasePackageDelivery.sweepLegacySharedCache(),
    sweepOrphanedCaseImportStaging: () =>
      sweepSomaCaseImportStaging(join(projectLifecycle.dataRoot, SOMA_PROJECTS_DIR))
  }
}

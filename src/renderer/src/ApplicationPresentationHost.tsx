import { RuntimeUpdateOutcomeNotice } from '@/components/runtime-update-outcome-notice'
import { SideChatProvider } from './pages/workspace/use-side-chat-controller'
import { WorkspaceComposerDraftsProvider } from './pages/workspace/workspace-composer-drafts'
import { LoaderCircle } from 'lucide-react'
import { lazy, memo, Suspense, useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DeferredPresentationOwner } from '@/components/DeferredPresentationOwner'
import { CloseConfirmModal } from '@/components/CloseConfirmModal'
import { ActionToast, ActionToastStack, BottomNoticeStack } from '@/components/ActionToast'
import { ConnectorAuthToast } from '@/components/ConnectorAuthToast'
import { DataRootMissingDialog } from '@/components/DataRootMissingDialog'
import { ErrorNotice } from '@/components/error-notice'
import { LegacyDataMoveDialog } from '@/components/LegacyDataMoveDialog'
import { LifecycleToast } from '@/components/LifecycleToast'
import { LanguageSaveToast } from '@/components/LanguageControls'
import { NotificationLiveToast } from '@/components/NotificationLiveToast'
import { OpenScienceLogoLoader } from '@/components/OpenScienceLogoLoader'
import { useSettingsUndoPortal } from '@/components/use-settings-undo-portal'
import { PermissionUndoSnackbar } from '@/components/PermissionUndoSnackbar'
import { SessionCatalogRecoveryAlert } from '@/components/SessionCatalogRecoveryAlert'
import { SessionPersistenceAlert } from '@/components/SessionPersistenceAlert'
import { StorageCleanupToast } from '@/components/StorageCleanupToast'
import { WebEventRecoveryDialog } from '@/components/WebEventRecoveryDialog'
import { useApplicationEventBindings } from '@/hooks/useApplicationEventBindings'
import { useWarmSomaLibraries } from '@/hooks/useWarmSomaLibraries'
import { useApplicationStartup } from '@/hooks/useApplicationStartup'
import { WorkspaceAgentRuntimeProvider } from '@/lib/acp/useWorkspaceAgentRuntime'
import { WorkspaceComputeRecoveryBridge } from '@/lib/compute/WorkspaceComputeRecoveryBridge'
import { SOMA_MANAGED_MODELS_ONLY, SOMA_SINGLE_AGENT_BUILD } from '@/lib/product-mode'
import { useSomaNavigationStore } from '@/pages/soma/soma-navigation-store'
import { useSomaResourceSearchIntentStore } from '@/pages/soma/soma-resource-search-intent'
import { useSomaPublicConfig } from '@/pages/soma/soma-public-config-context'
import { SomaPublicConfigProvider } from '@/pages/soma/soma-public-config'
import { SomaAccountGateProvider } from '@/pages/soma/soma-account-gate'
import { SomaResearchDraftRecovery } from '@/pages/soma/SomaResearchDraftRecovery'
import { SomaStartupResearchLanding } from '@/pages/soma/SomaStartupResearchLanding'
import { SomaSessionActionabilityContext } from '@/pages/soma/soma-session-actionability'
import { useSomaAccountChangeReset } from '@/pages/soma/useSomaAccountChangeReset'
import { isSomaCaseStoreEnabled } from '@/pages/soma/soma-case-store-gate'
import { isSomaScheduledTasksEnabled } from '@/pages/soma/soma-scheduled-tasks-gate'
import type { SettingsPageHandle } from '@/pages/settings/SettingsPage'
import { EnvStatusBanner } from '@/pages/workspace/EnvStatusBanner'
import {
  WorkspaceMessageQueueProvider,
  WorkspaceMessageQueueRuntimeBridge
} from '@/pages/workspace/workspace-message-queue-controller'

const WorkspacePage = lazy(() =>
  import('@/pages/workspace/WorkspacePage').then(({ WorkspacePage }) => ({
    default: WorkspacePage
  }))
)
const LiteratureLibraryPage = lazy(() =>
  import('@/pages/literature/LiteratureLibraryPage').then(({ LiteratureLibraryPage }) => ({
    default: LiteratureLibraryPage
  }))
)
const SomaResourcePage = lazy(() =>
  import('@/pages/soma/SomaResourcePage').then(({ SomaResourcePage }) => ({
    default: SomaResourcePage
  }))
)
const SomaSpecialistsPage = lazy(() =>
  import('@/pages/soma/SomaSpecialistsPage').then(({ SomaSpecialistsPage }) => ({
    default: SomaSpecialistsPage
  }))
)
const SomaWorkflowsPage = lazy(() =>
  import('@/pages/soma/SomaWorkflowsPage').then(({ SomaWorkflowsPage }) => ({
    default: SomaWorkflowsPage
  }))
)
const SomaProjectsPage = lazy(() =>
  import('@/pages/soma/SomaProjectsPage').then(({ SomaProjectsPage }) => ({
    default: SomaProjectsPage
  }))
)
const SomaScheduledTasksPage = lazy(() =>
  import('@/pages/soma/SomaScheduledTasksPage').then(({ SomaScheduledTasksPage }) => ({
    default: SomaScheduledTasksPage
  }))
)

const SomaCasesPage = lazy(() =>
  import('@/pages/soma/SomaCasesPage').then(({ SomaCasesPage }) => ({
    default: SomaCasesPage
  }))
)

const StableLiteratureLibraryPage = memo(LiteratureLibraryPage)

const RouteLoadingFallback = ({ label }: { label: string }): React.JSX.Element => (
  <div
    role="status"
    aria-live="polite"
    className="flex h-full min-h-[320px] w-full items-center justify-center bg-bg-10 text-text-100"
  >
    <span className="inline-flex items-center gap-2 text-sm">
      <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden="true" />
      {label}
    </span>
  </div>
)

const OnboardingWizard = lazy(() =>
  import('@/pages/onboarding/OnboardingWizard').then(({ OnboardingWizard }) => ({
    default: OnboardingWizard
  }))
)
const SettingsPage = lazy(() =>
  import('@/pages/settings/SettingsPage').then(({ SettingsPage }) => ({ default: SettingsPage }))
)
const ComputeApprovalDialog = lazy(() =>
  import('@/pages/settings/ComputeApprovalDialog').then(({ ComputeApprovalDialog }) => ({
    default: ComputeApprovalDialog
  }))
)
const ConnectorApprovalDialog = lazy(() =>
  import('@/pages/settings/ConnectorApprovalDialog').then(({ ConnectorApprovalDialog }) => ({
    default: ConnectorApprovalDialog
  }))
)
const ConnectorCredentialDialog = lazy(() =>
  import('@/pages/settings/ConnectorCredentialDialog').then(({ ConnectorCredentialDialog }) => ({
    default: ConnectorCredentialDialog
  }))
)
const SkillImportApprovalDialog = lazy(() =>
  import('@/pages/settings/SkillImportApprovalDialog').then(({ SkillImportApprovalDialog }) => ({
    default: SkillImportApprovalDialog
  }))
)

const GlobalSearchDialog = lazy(() =>
  import('@/components/global-search/GlobalSearchDialog').then(({ GlobalSearchDialog }) => ({
    default: GlobalSearchDialog
  }))
)
const UpdateDialog = lazy(() =>
  import('@/components/UpdateDialog').then(({ UpdateDialog }) => ({ default: UpdateDialog }))
)

const StartupIssueDialog = lazy(() =>
  import('@/components/startup-issue-dialog').then(({ StartupIssueDialog }) => ({
    default: StartupIssueDialog
  }))
)

const ApplicationPresentationHost = (): React.JSX.Element => {
  const startup = useApplicationStartup()
  return (
    <SomaPublicConfigProvider>
      <SomaAccountGateProvider
        phase={startup.account.phase}
        status={startup.account.status}
        refresh={startup.account.refresh}
      >
        <SideChatProvider
          persistence={{
            ready: startup.sessions.isReady,
            blockedSessionIds: startup.sessions.persistenceBlockedSessionIds
          }}
        >
          <ApplicationPresentationContent startup={startup} />
        </SideChatProvider>
      </SomaAccountGateProvider>
    </SomaPublicConfigProvider>
  )
}

const ApplicationPresentationContent = ({
  startup
}: {
  startup: ReturnType<typeof useApplicationStartup>
}): React.JSX.Element => {
  const { t } = useTranslation()
  const [settingsIssueOpen, setSettingsIssueOpen] = useState(false)
  const settingsPageRef = useRef<SettingsPageHandle>(null)
  const closeActiveSettingsPane = useCallback(() => settingsPageRef.current?.closeActivePane(), [])
  const requestSettingsLeave = useCallback((leave: () => void) => {
    if (settingsPageRef.current) settingsPageRef.current.requestLeave(leave)
    else leave()
  }, [])
  const events = useApplicationEventBindings({
    startupView: startup.settings.startupView,
    sessionPersistence: startup.sessions,
    hasDataRootRecovery: startup.storageRecovery.missingDataRoot !== undefined,
    hasLegacyDataMove: startup.storageRecovery.legacyMove !== undefined,
    closeActiveSettingsPane,
    requestSettingsLeave
  })
  const { sessions } = startup
  useSomaAccountChangeReset(sessions.retryLoad)
  const { presentation } = events
  const somaPage = useSomaNavigationStore((state) => state.page)
  const resourceSearchIntent = useSomaResourceSearchIntentStore((state) => state.intent)
  const { config: publicConfig } = useSomaPublicConfig()
  const caseStoreEnabled = isSomaCaseStoreEnabled(publicConfig)
  const scheduledTasksEnabled = isSomaScheduledTasksEnabled()
  const undoPortal = useSettingsUndoPortal(
    <PermissionUndoSnackbar allowsArchiveShortcut={events.allowsArchiveUndoShortcut} />
  )
  useWarmSomaLibraries()

  if (
    !startup.settings.isLoaded ||
    (startup.settings.startupView !== 'app' && startup.settings.isLoading)
  ) {
    if (startup.settings.loadError) {
      return (
        <main
          role="alert"
          className="flex min-h-svh items-center justify-center bg-background p-6 text-foreground"
        >
          <ErrorNotice
            fullPage
            title={t('Settings could not be loaded')}
            description={t('Soma could not load settings. Retry to continue.')}
            errorCode={
              startup.settings.loadFailure
                ? `SETTINGS_${startup.settings.loadFailure.toUpperCase().replaceAll('-', '_')}`
                : undefined
            }
            issueLink={{
              label: t('View diagnostics'),
              tooltip: t('Save a local diagnostic copy for support.'),
              onClick: () => setSettingsIssueOpen(true)
            }}
            primaryButton={{
              label: startup.settings.isLoading ? t('Retrying…') : t('Retry'),
              onClick: () => void startup.settings.retry(),
              loading: startup.settings.isLoading
            }}
          />
          {settingsIssueOpen ? (
            <Suspense fallback={null}>
              <StartupIssueDialog
                error={{
                  code: `SETTINGS_${(startup.settings.loadFailure ?? 'unknown').toUpperCase().replaceAll('-', '_')}`,
                  message: 'Soma could not load settings. Retry to continue.',
                  retryable: true,
                  diagnostics: `stage=settings-load; reason=${startup.settings.loadFailure ?? 'unknown'}; attempt=${startup.settings.loadAttempt}; revision=${startup.settings.snapshotRevision}`
                }}
                onClose={() => setSettingsIssueOpen(false)}
              />
            </Suspense>
          ) : null}
        </main>
      )
    }

    return (
      <main
        data-testid="settings-startup-loading"
        role="status"
        className="flex min-h-svh items-center justify-center bg-background text-foreground"
      >
        <div className="flex flex-col items-center gap-14">
          <OpenScienceLogoLoader />
          <span className="sr-only">{t('Loading settings…')}</span>
        </div>
      </main>
    )
  }

  if (startup.settings.startupView === 'loading') {
    return (
      <main
        data-testid="account-startup-loading"
        role="status"
        className="flex min-h-svh items-center justify-center bg-background text-foreground"
      >
        <div className="flex flex-col items-center gap-14">
          <OpenScienceLogoLoader />
          <span className="sr-only">{t('Checking your Soma account…')}</span>
        </div>
      </main>
    )
  }

  if (startup.settings.startupView === 'onboarding') {
    return (
      <>
        <EnvStatusBanner
          ui={startup.environment.ui}
          onRetry={startup.environment.retry}
          onResetRecovery={events.environment.resetBlocked}
          statusError={startup.environment.statusError}
        />
        <Suspense
          fallback={
            <main className="flex min-h-svh items-center justify-center bg-background text-foreground">
              <OpenScienceLogoLoader />
            </main>
          }
        >
          <OnboardingWizard loadStorageInfo={startup.storageRecovery.loadInfo} />
        </Suspense>
      </>
    )
  }

  // Session hydration may be waiting behind the missing-root write gate. Keep recovery reachable
  // before the session-loading branch so reconnect/relocate/accept-empty can release that gate.
  if (startup.storageRecovery.missingDataRoot !== undefined && !startup.sessions.isHydrated) {
    return (
      <DataRootMissingDialog
        open
        dataRoot={startup.storageRecovery.missingDataRoot}
        onResolved={startup.storageRecovery.resolveMissingDataRoot}
      />
    )
  }

  if (!sessions.isHydrated && sessions.isLoading) {
    return (
      <main
        data-testid="session-persistence-startup-loading"
        role="status"
        className="flex min-h-svh items-center justify-center bg-background text-foreground"
      >
        <div className="flex flex-col items-center gap-14">
          <OpenScienceLogoLoader />
          <span className="sr-only">{t('Loading saved conversations…')}</span>
        </div>
      </main>
    )
  }

  if (!sessions.isHydrated && sessions.loadError) {
    return (
      <main
        data-testid="session-persistence-startup-error"
        className="flex min-h-svh items-center justify-center bg-background p-6 text-foreground"
      >
        <SessionPersistenceAlert
          title={t('Saved conversations could not be loaded')}
          message={sessions.loadError}
          inline
          className="max-w-md"
          onRetry={sessions.retryLoad}
        />
      </main>
    )
  }

  const activePresentation = presentation.active
  const isBasePresentationActive = activePresentation === 'base' || activePresentation === 'preview'
  const writeErrorAlert = sessions.writeError ? (
    <SessionPersistenceAlert
      title={
        sessions.writeErrorRetryable
          ? t('Conversation storage needs attention')
          : t('Conversation storage limit reached')
      }
      message={sessions.writeError}
      onDismiss={sessions.writeErrorRetryable ? sessions.dismissWriteWarning : undefined}
      onRetry={sessions.writeErrorRetryable ? sessions.retryWrites : undefined}
      onAction={
        sessions.writeErrorRetryable
          ? undefined
          : () => {
              sessions.startNewConversationAfterSizeLimit()
            }
      }
      actionLabel={sessions.writeErrorRetryable ? undefined : t('New conversation')}
    />
  ) : null
  const quitPersistenceAlert = startup.quitPersistence.notice ? (
    <SessionPersistenceAlert
      className="z-[70]!"
      title={t('Quit was canceled')}
      message={
        startup.quitPersistence.notice.reason === 'conflict'
          ? t('A conversation changed elsewhere and could not be saved safely.')
          : t('Some changes have not been saved.')
      }
      onDismiss={startup.quitPersistence.dismissNotice}
      onRetry={() => {
        sessions.retryWrites()
        if (startup.quitPersistence.notice?.reason === 'conflict') {
          startup.quitPersistence.dismissNotice()
          return
        }
        void startup.quitPersistence.retryPersistence().catch(() => undefined)
      }}
    />
  ) : null

  return (
    <>
      <SomaStartupResearchLanding />
      <WorkspaceAgentRuntimeProvider onSessionSizeLimit={sessions.reportSessionSizeLimit}>
        <WorkspaceComposerDraftsProvider>
          <SomaResearchDraftRecovery />
          <WorkspaceMessageQueueProvider>
            <div
              className="contents"
              inert={!isBasePresentationActive}
              aria-hidden={isBasePresentationActive ? undefined : true}
            >
              <WorkspaceMessageQueueRuntimeBridge
                persistenceBlockedSessionIds={sessions.persistenceBlockedSessionIds}
              />
              <SomaSessionActionabilityContext.Provider
                value={{
                  canMutate: sessions.hasCompleteSessionCatalog,
                  canDelete: sessions.canDeleteSessionsAndProjects
                }}
              >
                <Suspense fallback={<RouteLoadingFallback label={t('Loading…')} />}>
                  {events.navigation.view === 'home' ? (
                    somaPage === 'skills' ? (
                      <SomaResourcePage
                        key={`skills:${resourceSearchIntent?.kind === 'skills' ? resourceSearchIntent.requestId : 0}`}
                        kind="skills"
                        searchIntent={resourceSearchIntent}
                      />
                    ) : somaPage === 'specialists' ? (
                      <SomaSpecialistsPage key="specialists" />
                    ) : somaPage === 'workflows' ? (
                      <SomaWorkflowsPage key="workflows" />
                    ) : somaPage === 'connectors' ? (
                      <SomaResourcePage
                        key={`connectors:${resourceSearchIntent?.kind === 'connectors' ? resourceSearchIntent.requestId : 0}`}
                        kind="connectors"
                        searchIntent={resourceSearchIntent}
                      />
                    ) : somaPage === 'tasks' && scheduledTasksEnabled ? (
                      <SomaScheduledTasksPage key="tasks" />
                    ) : somaPage === 'cases' && caseStoreEnabled ? (
                      <SomaCasesPage key="cases" />
                    ) : (
                      <SomaProjectsPage
                        canDeleteProjects={sessions.canDeleteSessionsAndProjects}
                        hasCompleteSessionCatalog={sessions.hasCompleteSessionCatalog}
                      />
                    )
                  ) : events.navigation.view === 'library' ? (
                    <StableLiteratureLibraryPage />
                  ) : (
                    <WorkspacePage
                      isSessionPersistenceHydrated={sessions.isHydrated}
                      isSessionPersistenceReady={sessions.isReady}
                      persistenceBlockedSessionIds={sessions.persistenceBlockedSessionIds}
                      onSessionSizeLimit={sessions.reportSessionSizeLimit}
                      canDeleteConversations={sessions.canDeleteSessionsAndProjects}
                      isPreviewPresentationActive={isBasePresentationActive}
                    />
                  )}
                </Suspense>
              </SomaSessionActionabilityContext.Provider>
            </div>
            <ActionToastStack>
              <div
                className="contents"
                inert={!isBasePresentationActive}
                aria-hidden={isBasePresentationActive ? undefined : true}
              >
                {sessions.catalogRecovery.kind !== 'ready' ? null : sessions.loadError ? (
                  <SessionPersistenceAlert
                    title={t('Saved conversations could not be loaded')}
                    message={sessions.loadError}
                    onRetry={sessions.retryLoad}
                  />
                ) : startup.quitPersistence.notice ? null : writeErrorAlert ? (
                  writeErrorAlert
                ) : sessions.loadWarning ? (
                  <SessionPersistenceAlert
                    title={t('Saved conversation data was damaged')}
                    message={sessions.loadWarning}
                    variant="warning"
                    onDismiss={sessions.dismissLoadWarning}
                  />
                ) : null}
                {sessions.catalogRecovery.kind !== 'ready' && !startup.quitPersistence.notice
                  ? writeErrorAlert
                  : null}
                <LifecycleToast
                  notice={events.lifecycle.notice}
                  onDismiss={events.lifecycle.dismissNotice}
                  onView={events.lifecycle.viewNotice}
                />
                <ConnectorAuthToast />
                <StorageCleanupToast />
                {events.notification.unavailableToken !== undefined ? (
                  <ActionToast
                    key={events.notification.unavailableToken}
                    title={t('This session was deleted or is unavailable.')}
                    dismissLabel={t('Close')}
                    onDismiss={events.notification.dismissUnavailable}
                    autoDismissMs={6000}
                    testId="notification-target-unavailable-toast"
                  />
                ) : null}
                <LanguageSaveToast />
                {undoPortal.background}
              </div>
              <RuntimeUpdateOutcomeNotice />
            </ActionToastStack>
            <BottomNoticeStack>
              <div
                className="contents"
                inert={!isBasePresentationActive}
                aria-hidden={isBasePresentationActive ? undefined : true}
              >
                <EnvStatusBanner
                  ui={startup.environment.ui}
                  onRetry={startup.environment.retry}
                  statusError={startup.environment.statusError}
                  onResetRecovery={events.environment.resetBlocked}
                  onOpenRuntimes={events.settings.openRuntimes}
                />
                {sessions.catalogRecovery.kind !== 'ready' ? (
                  <SessionCatalogRecoveryAlert
                    recovery={sessions.catalogRecovery}
                    onRetry={sessions.retryLoad}
                    onOpenRecoveryFolder={window.api.sessions.openRecoveryFolder}
                  />
                ) : null}
                <WorkspaceComputeRecoveryBridge enabled={sessions.isReady} />
                <NotificationLiveToast />
              </div>
            </BottomNoticeStack>
            {quitPersistenceAlert}
          </WorkspaceMessageQueueProvider>
        </WorkspaceComposerDraftsProvider>
      </WorkspaceAgentRuntimeProvider>
      <WebEventRecoveryDialog
        active={activePresentation === 'webEventRecovery'}
        phase={events.webEventConnectionPhase}
      />
      <Suspense fallback={null}>
        <SettingsPage
          ref={settingsPageRef}
          presentation="page"
          managedModelsOnly={SOMA_MANAGED_MODELS_ONLY || SOMA_SINGLE_AGENT_BUILD}
          undoHostRef={undoPortal.settingsHostRef}
          open={activePresentation === 'settings'}
          onClose={events.settings.close}
          onOpenSession={events.settings.openSession}
          canDeleteProjects={sessions.canDeleteSessionsAndProjects}
          hasCompleteSessionCatalog={sessions.hasCompleteSessionCatalog}
          catalogRecovery={sessions.catalogRecovery}
          onRetryCatalogRecovery={sessions.retryLoad}
          sessionLoadError={sessions.loadError}
        />
      </Suspense>
      <Suspense fallback={null}>
        <ConnectorApprovalDialog
          active={activePresentation === 'connectorApproval'}
          blockedSessionIds={events.blockedApprovalSessionIds}
        />
      </Suspense>
      <Suspense fallback={null}>
        <ConnectorCredentialDialog active={activePresentation === 'credentialRequest'} />
      </Suspense>
      <Suspense fallback={null}>
        <ComputeApprovalDialog
          active={activePresentation === 'computeApproval'}
          blockedSessionIds={events.blockedApprovalSessionIds}
        />
      </Suspense>
      <DeferredPresentationOwner active={activePresentation === 'skillImportApproval'}>
        {(active) => (
          <SkillImportApprovalDialog
            active={active}
            blockedSessionIds={events.blockedApprovalSessionIds}
          />
        )}
      </DeferredPresentationOwner>
      <DeferredPresentationOwner active={activePresentation === 'update'}>
        {(active) => <UpdateDialog active={active} />}
      </DeferredPresentationOwner>
      <CloseConfirmModal
        active={activePresentation === 'closeConfirmation'}
        onOpenChange={events.closeConfirmation.setOpen}
      />
      {activePresentation === 'globalSearch' ? (
        <Suspense fallback={null}>
          <GlobalSearchDialog
            open
            onOpenChange={events.globalSearch.setOpen}
            isSessionPersistenceReady={sessions.isReady}
            onOpenRecovery={
              sessions.catalogRecovery.kind !== 'ready'
                ? events.globalSearch.openRecovery
                : undefined
            }
          />
        </Suspense>
      ) : null}
      <DataRootMissingDialog
        open={activePresentation === 'dataRootRecovery'}
        dataRoot={startup.storageRecovery.missingDataRoot ?? ''}
        onResolved={startup.storageRecovery.resolveMissingDataRoot}
      />
      {startup.storageRecovery.legacyMove ? (
        <LegacyDataMoveDialog
          active={activePresentation === 'legacyDataMove'}
          currentDataRoot={startup.storageRecovery.legacyMove.currentDataRoot}
          defaultDataRoot={startup.storageRecovery.legacyMove.defaultDataRoot}
          onDismiss={startup.storageRecovery.dismissLegacyMove}
        />
      ) : null}
    </>
  )
}

export { ApplicationPresentationHost }

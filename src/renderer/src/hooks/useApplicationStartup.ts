import { useCallback, useEffect, useState } from 'react'

import type { StorageInfo, StorageStatus } from '../../../shared/storage'
import type { SomaCommerceStatus } from '../../../shared/soma-commerce'
import { useDeepLinkNavigation } from '@/lib/deep-link'
import {
  useSessionPersistence,
  type SessionPersistenceState
} from '@/lib/session-persistence/session-persistence'
import { resolveStartupView, type StartupView } from '@/pages/onboarding/startup-gate'
import type { ProvisionUiState } from '@/lib/notebook-provisioning'
import {
  useQuitPersistenceFlush,
  type QuitPersistenceFlushProjection
} from '@/hooks/useQuitPersistenceFlush'
import { selectGlobalProvisionUi, useNotebookEnvStore } from '@/stores/notebook-env-store'
import { useProjectStore } from '@/stores/project-store'
import { useSettingsStore, type SettingsLoadFailure } from '@/stores/settings-store'
import { useStorageInfoStore } from '@/stores/storage-info-store'
import { useUpdateStore } from '@/stores/update-store'
import { SOMA_ACCOUNT_CHANGED_EVENT } from '@/pages/soma/soma-account-events'
import { ensureSomaManagedModelProvider } from '@/pages/soma/ensure-soma-managed-provider'

type LegacyDataMove = Readonly<{
  currentDataRoot: string
  defaultDataRoot: string
}>

type ApplicationStartupProjection = Readonly<{
  settings: Readonly<{
    isLoaded: boolean
    isLoading: boolean
    loadError: string | undefined
    loadFailure?: SettingsLoadFailure
    loadAttempt: number
    snapshotRevision: number
    startupView: StartupView | undefined
    retry: () => Promise<void>
  }>
  sessions: SessionPersistenceState
  account: Readonly<{
    phase: 'checking' | 'authenticated' | 'signed-out' | 'unavailable'
    status?: SomaCommerceStatus
    refresh: () => Promise<void>
  }>
  quitPersistence: QuitPersistenceFlushProjection
  environment: Readonly<{
    ui: ProvisionUiState
    statusError?: string
    retry: () => Promise<void>
  }>
  storageRecovery: Readonly<{
    missingDataRoot: string | undefined
    legacyMove: LegacyDataMove | undefined
    loadInfo: () => Promise<StorageInfo>
    resolveMissingDataRoot: () => void
    dismissLegacyMove: () => void
  }>
}>

// Owns application initialization order while projecting only the startup state and commands the
// presentation and event-binding modules need.
const useApplicationStartup = (): ApplicationStartupProjection => {
  const sessions = useSessionPersistence()
  const quitPersistence = useQuitPersistenceFlush()
  useDeepLinkNavigation({ isHydrated: sessions.isHydrated, isReady: sessions.isReady })

  const loadProjects = useProjectStore((state) => state.loadProjects)
  const loadDeletionCleanup = useProjectStore((state) => state.loadDeletionCleanup)
  const isSettingsLoaded = useSettingsStore((state) => state.isLoaded)
  const isSettingsLoading = useSettingsStore((state) => state.isLoading)
  const settingsLoadAttempt = useSettingsStore((state) => state.settingsLoadGeneration)
  const settingsSnapshotRevision = useSettingsStore((state) => state.settingsSnapshotRevision)
  const settingsLoadFailure = useSettingsStore((state) => state.loadFailure)
  const settingsLoadError = useSettingsStore((state) => state.loadError)
  const onboardingCompletedAt = useSettingsStore((state) => state.onboardingCompletedAt)
  const completeOnboarding = useSettingsStore((state) => state.completeOnboarding)
  const loadSettings = useSettingsStore((state) => state.load)
  const checkEnvironment = useSettingsStore((state) => state.checkEnvironment)
  const initUpdates = useUpdateStore((state) => state.init)
  const initEnvironment = useNotebookEnvStore((state) => state.init)
  const environmentUi = useNotebookEnvStore(selectGlobalProvisionUi)
  const environmentStatusError = useNotebookEnvStore((state) => state.statusError)
  const retryEnvironment = useNotebookEnvStore((state) => state.retry)
  const [missingDataRoot, setMissingDataRoot] = useState<string>()
  const [legacyMove, setLegacyMove] = useState<LegacyDataMove>()
  const [accountPhase, setAccountPhase] = useState<
    ApplicationStartupProjection['account']['phase']
  >(() => 'checking')
  const [accountStatus, setAccountStatus] = useState<SomaCommerceStatus>()

  const applyStorageStatus = useCallback((status: StorageStatus): void => {
    if (status.dataRootMissing) setMissingDataRoot(status.dataRoot)
    else if (status.legacyDataMovePrompt) {
      setLegacyMove({
        currentDataRoot: status.dataRoot,
        defaultDataRoot: status.defaultDataRoot
      })
    }
  }, [])
  const loadStorageStatus = useCallback(async (): Promise<StorageStatus> => {
    const status = await useStorageInfoStore.getState().loadStatus()
    applyStorageStatus(status)
    return status
  }, [applyStorageStatus])
  const loadStorageInfo = useCallback(async (): Promise<StorageInfo> => {
    const info = await useStorageInfoStore.getState().load()
    applyStorageStatus(info)
    return info
  }, [applyStorageStatus])
  const retrySettings = useCallback(async (): Promise<void> => {
    if (await loadSettings({ force: true })) await checkEnvironment()
  }, [checkEnvironment, loadSettings])
  const resolveMissingDataRoot = useCallback(() => setMissingDataRoot(undefined), [])
  const dismissLegacyMove = useCallback(() => setLegacyMove(undefined), [])

  const refreshAccount = useCallback(async (): Promise<void> => {
    const api = window.api?.somaCommerce
    if (!api?.getStatus) {
      setAccountStatus(undefined)
      setAccountPhase('unavailable')
      return
    }
    setAccountPhase('checking')
    try {
      const status = await api.getStatus()
      setAccountStatus(status)
      setAccountPhase(
        !status.configured || !status.reachable
          ? 'unavailable'
          : status.authenticated
            ? 'authenticated'
            : 'signed-out'
      )
    } catch {
      setAccountStatus(undefined)
      setAccountPhase('unavailable')
    }
  }, [])

  useEffect(() => initUpdates(), [initUpdates])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) void refreshAccount()
    })
    return () => {
      cancelled = true
    }
  }, [refreshAccount])

  useEffect(() => {
    if (accountPhase !== 'authenticated') return
    void ensureSomaManagedModelProvider().catch(() => undefined)
  }, [accountPhase])

  // First-run setup is no longer a launch gate. Once an account exists, persist the default workspace
  // selection in the background so the user can keep browsing without a full-screen setup flow.
  useEffect(() => {
    if (accountPhase !== 'authenticated' || onboardingCompletedAt !== undefined) return
    void completeOnboarding().catch(() => undefined)
  }, [accountPhase, completeOnboarding, onboardingCompletedAt])

  useEffect(() => {
    const onAccountChanged = (): void => {
      void refreshAccount()
    }
    window.addEventListener(SOMA_ACCOUNT_CHANGED_EVENT, onAccountChanged)
    return () => window.removeEventListener(SOMA_ACCOUNT_CHANGED_EVENT, onAccountChanged)
  }, [refreshAccount])

  // Mirrors the main-process provisioner once at launch. The returned UI projection drives the
  // top-level upgrade/error banner.
  useEffect(() => {
    void initEnvironment()
  }, [initEnvironment])

  // This lightweight status request deliberately does not calculate directory usage. Onboarding
  // requests the full StorageInfo independently when it needs location details.
  useEffect(() => {
    void Promise.resolve()
      .then(loadStorageStatus)
      .catch(() => undefined)
  }, [loadStorageStatus])

  // A successful Session retry re-runs this effect and clears a Project-list error caused by the
  // same transient storage outage.
  useEffect(() => {
    if (!isSettingsLoaded || !sessions.isHydrated || sessions.isLoading) return
    void loadProjects()
    void loadDeletionCleanup()
  }, [isSettingsLoaded, loadDeletionCleanup, loadProjects, sessions.isHydrated, sessions.isLoading])

  // Hydrate the persisted framework before checking it so the launch probe uses the selected runtime.
  useEffect(() => {
    let active = true
    void loadSettings().then((loaded) => {
      if (active && loaded) void checkEnvironment()
    })
    return () => {
      active = false
    }
  }, [checkEnvironment, loadSettings])

  return {
    settings: {
      isLoaded: isSettingsLoaded,
      isLoading: isSettingsLoading,
      loadError: settingsLoadError,
      loadFailure: settingsLoadFailure,
      loadAttempt: settingsLoadAttempt ?? 0,
      snapshotRevision: settingsSnapshotRevision ?? 0,
      startupView: isSettingsLoaded
        ? resolveStartupView({
            onboardingDone: onboardingCompletedAt !== undefined,
            accountState: accountPhase
          })
        : undefined,
      retry: retrySettings
    },
    sessions,
    account: {
      phase: accountPhase,
      status: accountStatus,
      refresh: refreshAccount
    },
    quitPersistence,
    environment: {
      ui: environmentUi,
      statusError: environmentStatusError,
      retry: retryEnvironment
    },
    storageRecovery: {
      missingDataRoot,
      legacyMove,
      loadInfo: loadStorageInfo,
      resolveMissingDataRoot,
      dismissLegacyMove
    }
  }
}

export { useApplicationStartup }
export type { ApplicationStartupProjection }

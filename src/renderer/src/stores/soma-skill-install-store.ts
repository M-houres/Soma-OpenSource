import { create } from 'zustand'

import { ReadDeadlineError, readWithDeadline } from '@/lib/read-with-deadline'
import { canonicalSomaSkillId, SOMA_BUNDLED_SKILLS } from '@/pages/soma/resource-catalog'
import { SOMA_PREINSTALLED_SKILL_ID_SET } from '@/pages/soma/soma-skill-group-catalog'
import type { SkillView } from '../../../shared/settings'
import type {
  SkillMarketplaceEntry,
  SkillMarketplaceInstallRequest,
  SkillMarketplaceInstallResult
} from '../../../shared/skill-marketplace'

import { useSettingsStore } from './settings-store'

export const SOMA_SKILL_CATALOG_TIMEOUT_MS = 12_000
export const SOMA_SKILL_REFRESH_TIMEOUT_MS = 20_000
export const SOMA_SKILL_BUNDLED_INSTALL_TIMEOUT_MS = 20_000
export const SOMA_SKILL_MARKETPLACE_INSTALL_TIMEOUT_MS = 45_000

export type SomaSkillInstallFailureCode =
  | 'settings-unavailable'
  | 'catalog-unavailable'
  | 'not-listed'
  | 'network'
  | 'revoked'
  | 'revocation-unavailable'
  | 'integrity'
  | 'storage'
  | 'conflict'
  | 'rollback-unavailable'
  | 'unavailable'
  | 'pending'
  | 'failed'

export type SomaSkillInstallFailureStage =
  'resolve' | 'download' | 'commit' | 'refresh' | 'enable' | 'transport'

export type SomaSkillInstallFailure = Readonly<{
  code: SomaSkillInstallFailureCode
  stage: SomaSkillInstallFailureStage
  retryable: boolean
  pending: boolean
}>

export type SomaSkillInstallSource = 'bundled' | 'marketplace'

export type SomaSkillInstallReceipt =
  | Readonly<{
      source: 'bundled'
      id: string
      status: 'imported' | 'unchanged' | 'updated'
    }>
  | Readonly<{
      source: 'marketplace'
      id: string
      status: 'imported' | 'unchanged' | 'updated'
      version: string
      refreshFailed?: boolean
    }>

export type SomaSkillInstallOperation = Readonly<{
  canonicalId: string
  attemptId: number
  phase: 'installing' | 'refresh_pending' | 'installed' | 'failed'
  source?: SomaSkillInstallSource
  receipt?: SomaSkillInstallReceipt
  refresh: 'pending' | 'complete' | 'failed'
  enabled?: boolean
  failure?: SomaSkillInstallFailure
  startedAt: number
  updatedAt: number
}>

export type SomaSkillInstallSuccess = Readonly<{
  ok: true
  canonicalId: string
  installedId: string
  source: SomaSkillInstallSource
  receipt: SomaSkillInstallReceipt
  refresh: 'complete' | 'pending' | 'failed'
  enabled?: boolean
  skill?: SkillView
}>

export type SomaSkillInstallFailureResult = Readonly<{
  ok: false
  canonicalId: string
  failure: SomaSkillInstallFailure
}>

export type SomaSkillInstallOutcome = SomaSkillInstallSuccess | SomaSkillInstallFailureResult

export type SomaSkillInstallOptions = Readonly<{
  preferredSource?: 'auto' | SomaSkillInstallSource | 'preinstalled'
  marketplaceRequest?: SkillMarketplaceInstallRequest
  expectedVersion?: string | null
  updateToken?: string
  rollbackVersion?: string
  forceInstall?: boolean
  fallbackToBundled?: boolean
  deferRefresh?: boolean
  displayName?: string
  description?: string
  ensureEnabled?: boolean
  catalogTimeoutMs?: number
  installTimeoutMs?: number
  refreshTimeoutMs?: number
}>

type SomaSkillInstallStore = {
  operations: Readonly<Record<string, SomaSkillInstallOperation>>
  begin: (canonicalId: string, source?: SomaSkillInstallSource) => SomaSkillInstallOperation
  commit: (
    canonicalId: string,
    receipt: SomaSkillInstallReceipt,
    skill?: SkillView,
    attemptId?: number
  ) => void
  settle: (
    canonicalId: string,
    update: Pick<SomaSkillInstallOperation, 'refresh' | 'enabled'> & {
      skill?: SkillView
    },
    attemptId?: number
  ) => void
  fail: (canonicalId: string, failure: SomaSkillInstallFailure, attemptId?: number) => void
  reconcile: (skills: readonly SkillView[]) => void
  forget: (canonicalId: string) => void
}

const bundledIds = new Set(
  [...SOMA_BUNDLED_SKILLS.map((skill) => skill.id), ...SOMA_PREINSTALLED_SKILL_ID_SET].map(
    canonicalSomaSkillId
  )
)
let attemptSequence = 0

const skillMatches = (skill: SkillView, canonicalId: string): boolean =>
  canonicalSomaSkillId(skill.id) === canonicalId ||
  canonicalSomaSkillId(skill.name) === canonicalId ||
  canonicalSomaSkillId(skill.displayName) === canonicalId

const findInstalledSkill = (
  skills: readonly SkillView[],
  canonicalId: string
): SkillView | undefined =>
  skills.find((skill) => skill.available !== false && skillMatches(skill, canonicalId))

const failure = (
  code: SomaSkillInstallFailureCode,
  stage: SomaSkillInstallFailureStage,
  options: { retryable?: boolean; pending?: boolean } = {}
): SomaSkillInstallFailure => ({
  code,
  stage,
  retryable: options.retryable ?? (code === 'network' || code === 'catalog-unavailable'),
  pending: options.pending ?? code === 'pending'
})

const marketplaceCatalogFailure = (
  error: Extract<
    Awaited<ReturnType<Window['api']['settings']['listSkillMarketplace']>>,
    { ok: false }
  >['error']
): SomaSkillInstallFailure => {
  if (error === 'network') return failure('network', 'resolve', { retryable: true })
  if (error === 'revoked') return failure('revoked', 'resolve')
  if (error === 'revocation-unavailable')
    return failure('revocation-unavailable', 'resolve', { retryable: true })
  if (error === 'integrity') return failure('integrity', 'resolve')
  if (error === 'storage') return failure('storage', 'resolve')
  return failure('catalog-unavailable', 'resolve')
}

const marketplaceInstallFailure = (
  error: Extract<SkillMarketplaceInstallResult, { ok: false }>['error']
): SomaSkillInstallFailure => {
  if (error === 'network') return failure('network', 'download', { retryable: true })
  if (error === 'revoked') return failure('revoked', 'download')
  if (error === 'revocation-unavailable')
    return failure('revocation-unavailable', 'download', { retryable: true })
  if (error === 'integrity') return failure('integrity', 'download')
  if (error === 'storage') return failure('storage', 'commit')
  if (error === 'conflict') return failure('conflict', 'commit')
  if (error === 'rollback-unavailable') return failure('rollback-unavailable', 'commit')
  if (error === 'snapshot-unavailable')
    return failure('catalog-unavailable', 'resolve', { retryable: true })
  return failure('failed', 'commit', { retryable: true })
}

const projectMarketplaceSkill = (
  canonicalId: string,
  receipt: Extract<SomaSkillInstallReceipt, { source: 'marketplace' }>,
  displayName: string | undefined,
  description: string | undefined
): SkillView => {
  const current = useSettingsStore.getState().skills
  const existing = current.find((skill) => skillMatches(skill, canonicalId))
  if (existing && existing.available !== false) return existing
  const skill: SkillView = {
    id: receipt.id,
    name: canonicalId,
    displayName: displayName?.trim() || canonicalId,
    description: description?.trim() || '',
    source: 'imported',
    updatedAt: new Date().toISOString(),
    enabled: true
  }
  useSettingsStore.setState({
    skills: existing
      ? current.map((candidate) => (candidate.id === existing.id ? skill : candidate))
      : [skill, ...current],
    skillsLoaded: true
  })
  return skill
}

const projectBundledSkills = (skills: readonly SkillView[]): void => {
  if (skills.length === 0) return
  useSettingsStore.setState({ skills: [...skills], skillsLoaded: true })
}

const reconcileOperations = (
  operations: Readonly<Record<string, SomaSkillInstallOperation>>,
  skills: readonly SkillView[]
): Readonly<Record<string, SomaSkillInstallOperation>> => {
  let changed = false
  const next: Record<string, SomaSkillInstallOperation> = { ...operations }
  for (const [canonicalId, operation] of Object.entries(operations)) {
    const skill = findInstalledSkill(skills, canonicalId)
    if (!skill) {
      if (operation.phase === 'installed' && operation.refresh === 'complete') {
        delete next[canonicalId]
        changed = true
      }
      continue
    }
    if (
      operation.phase === 'installed' &&
      operation.refresh === 'complete' &&
      operation.enabled === skill.enabled
    ) {
      continue
    }
    next[canonicalId] = {
      ...operation,
      phase: 'installed',
      refresh: 'complete',
      enabled: skill.enabled,
      failure: undefined,
      updatedAt: Date.now()
    }
    changed = true
  }
  return changed ? next : operations
}

export const useSomaSkillInstallStore = create<SomaSkillInstallStore>((set, get) => ({
  operations: {},
  begin: (canonicalId, source) => {
    const now = Date.now()
    const attemptId = ++attemptSequence
    const operation: SomaSkillInstallOperation = {
      canonicalId,
      attemptId,
      phase: 'installing',
      ...(source ? { source } : {}),
      refresh: 'pending',
      startedAt: now,
      updatedAt: now
    }
    set((state) => ({ operations: { ...state.operations, [canonicalId]: operation } }))
    return operation
  },
  commit: (canonicalId, receipt, skill, attemptId) => {
    const current = get().operations[canonicalId]
    if (!current || (attemptId !== undefined && current.attemptId !== attemptId)) return
    set((state) => ({
      operations: {
        ...state.operations,
        [canonicalId]: {
          ...current,
          phase: 'refresh_pending',
          source: receipt.source,
          receipt,
          refresh: 'pending',
          enabled: skill?.enabled,
          failure: undefined,
          updatedAt: Date.now()
        }
      }
    }))
  },
  settle: (canonicalId, update, attemptId) => {
    const current = get().operations[canonicalId]
    if (!current || (attemptId !== undefined && current.attemptId !== attemptId)) return
    set((state) => ({
      operations: {
        ...state.operations,
        [canonicalId]: {
          ...current,
          phase: update.refresh === 'failed' ? 'installed' : 'installed',
          refresh: update.refresh,
          ...(update.enabled !== undefined ? { enabled: update.enabled } : {}),
          failure: undefined,
          updatedAt: Date.now()
        }
      }
    }))
  },
  fail: (canonicalId, failureValue, attemptId) => {
    const current = get().operations[canonicalId]
    if (attemptId !== undefined && current?.attemptId !== attemptId) return
    const now = Date.now()
    set((state) => ({
      operations: {
        ...state.operations,
        [canonicalId]: {
          ...(current ?? {
            canonicalId,
            attemptId: 0,
            phase: 'installing' as const,
            refresh: 'pending' as const,
            startedAt: now
          }),
          phase: 'failed',
          failure: failureValue,
          updatedAt: now
        }
      }
    }))
  },
  reconcile: (skills) => {
    const operations = reconcileOperations(get().operations, skills)
    if (operations !== get().operations) set({ operations })
  },
  forget: (canonicalId) => {
    set((state) => {
      if (!(canonicalId in state.operations)) return state
      const operations = { ...state.operations }
      delete operations[canonicalId]
      return { operations }
    })
  }
}))

export const reconcileSomaSkillInstallOperations = (skills: readonly SkillView[]): void => {
  useSomaSkillInstallStore.getState().reconcile(skills)
}

export const forgetSomaSkillInstallOperation = (rawId: string): void => {
  useSomaSkillInstallStore.getState().forget(canonicalSomaSkillId(rawId))
}

const subscribeToSkills = (
  useSettingsStore as typeof useSettingsStore & {
    subscribe?: (
      listener: (
        state: ReturnType<typeof useSettingsStore.getState>,
        previous: ReturnType<typeof useSettingsStore.getState>
      ) => void
    ) => () => void
  }
).subscribe

subscribeToSkills?.((state, previous) => {
  if (state.skills === previous.skills) return
  reconcileSomaSkillInstallOperations(state.skills)
})

const enableInstalledSkill = async (
  canonicalId: string,
  timeoutMs: number,
  fallbackSkill?: SkillView
): Promise<{ skill?: SkillView; enabled?: boolean; refresh: 'complete' | 'failed' }> => {
  try {
    await readWithDeadline(() => useSettingsStore.getState().loadSkills(true), timeoutMs)
    reconcileSomaSkillInstallOperations(useSettingsStore.getState().skills)
    const skill = findInstalledSkill(useSettingsStore.getState().skills, canonicalId)
    if (!skill)
      return fallbackSkill
        ? { skill: fallbackSkill, enabled: fallbackSkill.enabled, refresh: 'failed' }
        : { refresh: 'failed' }
    if (!skill.enabled) {
      try {
        await useSettingsStore.getState().setSkillEnabled(skill.id, true)
      } catch {
        const disabledSkill = { ...skill, enabled: false }
        useSettingsStore.setState((state) => ({
          skills: state.skills.map((candidate) =>
            candidate.id === skill.id ? disabledSkill : candidate
          )
        }))
        return { skill: disabledSkill, enabled: false, refresh: 'complete' }
      }
      const enabledSkill = findInstalledSkill(useSettingsStore.getState().skills, canonicalId) ?? {
        ...skill,
        enabled: true
      }
      return { skill: enabledSkill, enabled: true, refresh: 'complete' }
    }
    return { skill, enabled: skill.enabled, refresh: 'complete' }
  } catch {
    const skill = findInstalledSkill(useSettingsStore.getState().skills, canonicalId)
    const effective = skill ?? fallbackSkill
    return effective
      ? { skill: effective, enabled: effective.enabled, refresh: 'failed' }
      : { refresh: 'failed' }
  }
}

const finalizeCommittedInstall = async ({
  canonicalId,
  attemptId,
  receipt,
  ensureEnabled,
  refreshTimeoutMs,
  deferRefresh,
  skill,
  displayName,
  description
}: {
  canonicalId: string
  attemptId: number
  receipt: SomaSkillInstallReceipt
  ensureEnabled: boolean
  refreshTimeoutMs: number
  deferRefresh: boolean
  skill?: SkillView
  displayName?: string
  description?: string
}): Promise<SomaSkillInstallSuccess> => {
  const projectedSkill =
    skill ??
    (receipt.source === 'marketplace'
      ? projectMarketplaceSkill(canonicalId, receipt, displayName, description)
      : findInstalledSkill(useSettingsStore.getState().skills, canonicalId))

  useSomaSkillInstallStore.getState().commit(canonicalId, receipt, projectedSkill, attemptId)
  const refreshResult = deferRefresh
    ? {
        skill: projectedSkill,
        enabled: projectedSkill?.enabled,
        refresh: 'pending' as const
      }
    : ensureEnabled
      ? await enableInstalledSkill(canonicalId, refreshTimeoutMs, projectedSkill)
      : {
          skill: projectedSkill,
          enabled: projectedSkill?.enabled,
          refresh: 'complete' as const
        }
  const refresh =
    receipt.source === 'marketplace' && receipt.refreshFailed ? 'failed' : refreshResult.refresh
  useSomaSkillInstallStore.getState().settle(
    canonicalId,
    {
      refresh,
      enabled: refreshResult.enabled,
      ...(refreshResult.skill ? { skill: refreshResult.skill } : {})
    },
    attemptId
  )
  return {
    ok: true,
    canonicalId,
    installedId: receipt.id,
    source: receipt.source,
    receipt,
    refresh,
    ...(refreshResult.enabled !== undefined ? { enabled: refreshResult.enabled } : {}),
    ...(refreshResult.skill ? { skill: refreshResult.skill } : {})
  }
}

const markPending = (
  canonicalId: string,
  stage: SomaSkillInstallFailureStage,
  attemptId: number
): void => {
  useSomaSkillInstallStore
    .getState()
    .fail(canonicalId, failure('pending', stage, { pending: true }), attemptId)
}

const settledLateMarketplaceInstall = async ({
  canonicalId,
  attemptId,
  settlement,
  ensureEnabled,
  refreshTimeoutMs,
  deferRefresh,
  displayName,
  description
}: {
  canonicalId: string
  attemptId: number
  settlement: Awaited<ReturnType<Window['api']['settings']['installSkillMarketplace']>>
  ensureEnabled: boolean
  refreshTimeoutMs: number
  deferRefresh: boolean
  displayName?: string
  description?: string
}): Promise<void> => {
  if (!settlement.ok) {
    useSomaSkillInstallStore
      .getState()
      .fail(canonicalId, marketplaceInstallFailure(settlement.error), attemptId)
    return
  }
  const receipt: SomaSkillInstallReceipt = {
    source: 'marketplace',
    id: settlement.value.id,
    status: settlement.value.status,
    version: settlement.value.version,
    ...(settlement.value.refreshFailed ? { refreshFailed: true } : {})
  }
  await finalizeCommittedInstall({
    canonicalId,
    attemptId,
    receipt,
    ensureEnabled,
    refreshTimeoutMs,
    deferRefresh,
    displayName,
    description
  })
}

const installMarketplace = async (
  canonicalId: string,
  attemptId: number,
  request: SkillMarketplaceInstallRequest,
  options: SomaSkillInstallOptions
): Promise<SomaSkillInstallOutcome> => {
  const failAttempt = (value: SomaSkillInstallFailure): SomaSkillInstallFailureResult => {
    useSomaSkillInstallStore.getState().fail(canonicalId, value, attemptId)
    return { ok: false, canonicalId, failure: value }
  }
  const installApi = window.api?.settings?.installSkillMarketplace
  if (typeof installApi !== 'function')
    return failAttempt(failure('settings-unavailable', 'transport', { retryable: true }))

  const requestPromise = installApi(request)
  try {
    const result = await readWithDeadline(
      () => requestPromise,
      options.installTimeoutMs ?? SOMA_SKILL_MARKETPLACE_INSTALL_TIMEOUT_MS,
      (settlement) => {
        if (settlement.status === 'fulfilled') {
          void settledLateMarketplaceInstall({
            canonicalId,
            attemptId,
            settlement: settlement.value,
            ensureEnabled: options.ensureEnabled ?? true,
            refreshTimeoutMs: options.refreshTimeoutMs ?? SOMA_SKILL_REFRESH_TIMEOUT_MS,
            deferRefresh: options.deferRefresh ?? false,
            displayName: options.displayName,
            description: options.description
          }).catch(() => undefined)
        } else {
          useSomaSkillInstallStore
            .getState()
            .fail(canonicalId, failure('failed', 'transport', { retryable: true }), attemptId)
        }
      }
    )
    if (!result.ok) return failAttempt(marketplaceInstallFailure(result.error))
    const receipt: SomaSkillInstallReceipt = {
      source: 'marketplace',
      id: result.value.id,
      status: result.value.status,
      version: result.value.version,
      ...(result.value.refreshFailed ? { refreshFailed: true } : {})
    }
    return finalizeCommittedInstall({
      canonicalId,
      receipt,
      attemptId,
      ensureEnabled: options.ensureEnabled ?? true,
      refreshTimeoutMs: options.refreshTimeoutMs ?? SOMA_SKILL_REFRESH_TIMEOUT_MS,
      deferRefresh: options.deferRefresh ?? false,
      displayName: options.displayName,
      description: options.description
    })
  } catch (error) {
    if (error instanceof ReadDeadlineError) {
      markPending(canonicalId, 'commit', attemptId)
      return {
        ok: false,
        canonicalId,
        failure: failure('pending', 'commit', { pending: true })
      }
    }
    return failAttempt(failure('failed', 'transport', { retryable: true }))
  }
}

const installBundled = async (
  canonicalId: string,
  attemptId: number,
  options: SomaSkillInstallOptions
): Promise<SomaSkillInstallOutcome> => {
  const failAttempt = (value: SomaSkillInstallFailure): SomaSkillInstallFailureResult => {
    useSomaSkillInstallStore.getState().fail(canonicalId, value, attemptId)
    return { ok: false, canonicalId, failure: value }
  }
  const installApi = window.api?.settings?.installBundledSkill
  if (typeof installApi !== 'function')
    return failAttempt(failure('settings-unavailable', 'transport', { retryable: true }))

  const requestPromise = installApi(canonicalId)
  try {
    const result = await readWithDeadline(
      () => requestPromise,
      options.installTimeoutMs ?? SOMA_SKILL_BUNDLED_INSTALL_TIMEOUT_MS,
      (settlement) => {
        if (settlement.status === 'fulfilled') {
          const imported = settlement.value
          projectBundledSkills(imported.skills)
          const skill = findInstalledSkill(imported.skills, canonicalId)
          const receipt: SomaSkillInstallReceipt = {
            source: 'bundled',
            id: imported.id,
            status: imported.status
          }
          void finalizeCommittedInstall({
            canonicalId,
            attemptId,
            receipt,
            ensureEnabled: options.ensureEnabled ?? true,
            refreshTimeoutMs: options.refreshTimeoutMs ?? SOMA_SKILL_REFRESH_TIMEOUT_MS,
            deferRefresh: options.deferRefresh ?? false,
            skill,
            displayName: options.displayName,
            description: options.description
          }).catch(() => undefined)
        } else {
          useSomaSkillInstallStore
            .getState()
            .fail(canonicalId, failure('failed', 'commit', { retryable: true }), attemptId)
        }
      }
    )
    projectBundledSkills(result.skills)
    const skill = findInstalledSkill(result.skills, canonicalId)
    const receipt: SomaSkillInstallReceipt = {
      source: 'bundled',
      id: result.id,
      status: result.status
    }
    return finalizeCommittedInstall({
      canonicalId,
      receipt,
      attemptId,
      ensureEnabled: options.ensureEnabled ?? true,
      refreshTimeoutMs: options.refreshTimeoutMs ?? SOMA_SKILL_REFRESH_TIMEOUT_MS,
      deferRefresh: options.deferRefresh ?? false,
      skill,
      displayName: options.displayName,
      description: options.description
    })
  } catch (error) {
    if (error instanceof ReadDeadlineError) {
      markPending(canonicalId, 'commit', attemptId)
      return {
        ok: false,
        canonicalId,
        failure: failure('pending', 'commit', { pending: true })
      }
    }
    return failAttempt(failure('failed', 'transport', { retryable: true }))
  }
}

const resolveMarketplaceInstall = async (
  canonicalId: string,
  options: SomaSkillInstallOptions
): Promise<
  | { ok: true; request: SkillMarketplaceInstallRequest; entry?: SkillMarketplaceEntry }
  | { ok: false; failure: SomaSkillInstallFailure }
  | { ok: 'fallback' }
> => {
  if (options.marketplaceRequest) return { ok: true, request: options.marketplaceRequest }
  const listMarketplace = window.api?.settings?.listSkillMarketplace
  if (typeof listMarketplace !== 'function')
    return {
      ok: false,
      failure: failure('settings-unavailable', 'transport', { retryable: true })
    }

  try {
    let catalog = await readWithDeadline(
      () => listMarketplace(),
      options.catalogTimeoutMs ?? SOMA_SKILL_CATALOG_TIMEOUT_MS
    )
    if (!catalog.ok) {
      if (options.fallbackToBundled === true && bundledIds.has(canonicalId))
        return { ok: 'fallback' }
      return { ok: false, failure: marketplaceCatalogFailure(catalog.error) }
    }
    let entry = catalog.value.entries.find(
      (candidate) => canonicalSomaSkillId(candidate.id) === canonicalId
    )
    if (!entry) {
      catalog = await readWithDeadline(
        () => listMarketplace({ forceRefresh: true }),
        options.catalogTimeoutMs ?? SOMA_SKILL_CATALOG_TIMEOUT_MS
      )
      if (!catalog.ok) {
        if (options.fallbackToBundled === true && bundledIds.has(canonicalId))
          return { ok: 'fallback' }
        return { ok: false, failure: marketplaceCatalogFailure(catalog.error) }
      }
      entry = catalog.value.entries.find(
        (candidate) => canonicalSomaSkillId(candidate.id) === canonicalId
      )
    }
    if (!entry) return { ok: false, failure: failure('not-listed', 'resolve') }
    return {
      ok: true,
      entry,
      request: {
        id: entry.id,
        snapshotId: catalog.value.snapshotId,
        expectedVersion: options.expectedVersion ?? null,
        ...(options.updateToken ? { updateToken: options.updateToken } : {}),
        ...(options.rollbackVersion ? { rollbackVersion: options.rollbackVersion } : {})
      }
    }
  } catch {
    if (options.fallbackToBundled === true && bundledIds.has(canonicalId)) return { ok: 'fallback' }
    return {
      ok: false,
      failure: failure('catalog-unavailable', 'resolve', { retryable: true })
    }
  }
}

const activeInstalls = new Map<string, Promise<SomaSkillInstallOutcome>>()

const runInstall = async (
  rawId: string,
  options: SomaSkillInstallOptions
): Promise<SomaSkillInstallOutcome> => {
  const canonicalId = canonicalSomaSkillId(rawId)
  const autoSource = options.preferredSource === undefined || options.preferredSource === 'auto'
  const preferredSource = autoSource
    ? SOMA_PREINSTALLED_SKILL_ID_SET.has(canonicalId)
      ? 'bundled'
      : 'marketplace'
    : options.preferredSource === 'preinstalled'
      ? 'bundled'
      : options.preferredSource

  const operation = useSomaSkillInstallStore.getState().begin(canonicalId, preferredSource)
  const { attemptId } = operation

  const installed = options.forceInstall
    ? undefined
    : findInstalledSkill(useSettingsStore.getState().skills, canonicalId)
  if (installed) {
    const receipt: SomaSkillInstallReceipt =
      preferredSource === 'bundled'
        ? {
            source: 'bundled',
            id: installed.id,
            status: 'unchanged'
          }
        : {
            source: 'marketplace',
            id: installed.id,
            status: 'unchanged',
            version: ''
          }
    useSomaSkillInstallStore.getState().commit(canonicalId, receipt, installed, attemptId)
    useSomaSkillInstallStore.getState().settle(
      canonicalId,
      {
        refresh: 'complete',
        enabled: installed.enabled,
        skill: installed
      },
      attemptId
    )
    return {
      ok: true,
      canonicalId,
      installedId: installed.id,
      source: receipt.source,
      receipt,
      refresh: 'complete',
      enabled: installed.enabled,
      skill: installed
    }
  }

  if (preferredSource === 'bundled') return installBundled(canonicalId, attemptId, options)
  const resolved = await resolveMarketplaceInstall(canonicalId, {
    ...options,
    fallbackToBundled: options.fallbackToBundled ?? autoSource
  })
  if (resolved.ok === 'fallback') return installBundled(canonicalId, attemptId, options)
  if (resolved.ok === false) {
    useSomaSkillInstallStore.getState().fail(canonicalId, resolved.failure, attemptId)
    return { ok: false, canonicalId, failure: resolved.failure }
  }
  return installMarketplace(canonicalId, attemptId, resolved.request, {
    ...options,
    displayName: options.displayName ?? resolved.entry?.displayName,
    description: options.description ?? resolved.entry?.summary
  })
}

export const installSomaSkill = (
  rawId: string,
  options: SomaSkillInstallOptions = {}
): Promise<SomaSkillInstallOutcome> => {
  const canonicalId = canonicalSomaSkillId(rawId)
  const active = activeInstalls.get(canonicalId)
  if (active) return active
  const request = runInstall(rawId, options).finally(() => {
    if (activeInstalls.get(canonicalId) === request) activeInstalls.delete(canonicalId)
  })
  activeInstalls.set(canonicalId, request)
  return request
}

export const presentSomaSkillInstallFailure = (
  value: SomaSkillInstallFailure,
  translate: (key: string) => string
): string => {
  if (value.pending)
    return translate('Installation is still running. It will appear in your library when finished.')
  if (value.code === 'catalog-unavailable')
    return translate('The resource service is unavailable. Try again.')
  if (value.code === 'not-listed')
    return translate('This Skill is not currently available in the cloud catalog.')
  if (value.code === 'network')
    return translate('The resource service is unreachable. Check your connection and try again.')
  if (value.code === 'revoked')
    return translate('This Skill was withdrawn by Soma and cannot be installed.')
  if (value.code === 'revocation-unavailable')
    return translate(
      'Soma could not verify Skill withdrawal status. Check your connection and retry.'
    )
  if (value.code === 'integrity')
    return translate('This Skill failed its integrity check. Try again later.')
  if (value.code === 'storage')
    return translate('Soma could not write this Skill to disk. Check free space and permissions.')
  if (value.code === 'conflict')
    return translate('Another installed Skill uses the same name. Rename or remove it first.')
  if (value.code === 'rollback-unavailable')
    return translate('The previous version is no longer available in the local verified archive.')
  if (value.code === 'settings-unavailable')
    return translate('Settings are unavailable. Try again.')
  if (value.code === 'unavailable') return translate('This Skill is not currently available.')
  return translate('Could not install this Skill. Try again.')
}

export const resetSomaSkillInstallStoreForTests = (): void => {
  activeInstalls.clear()
  useSomaSkillInstallStore.setState({ operations: {} })
}

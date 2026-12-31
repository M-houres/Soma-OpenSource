// Durable per-project preview panel state, persisted in SQLite (see src/main/projects).
//
// Only restart-durable content is stored: file previews and the Session-scoped Subagents selection.
// Notebook and other tool tabs are runtime-only and re-appear from their existing owners.

import type { ProjectFileOriginSession } from './project-files'

export const PREVIEW_STATE_VERSION = 2
export const MAX_PERSISTED_PREVIEW_ITEMS = 100

const MAX_PREVIEW_ID_LENGTH = 512
const MAX_PREVIEW_LABEL_LENGTH = 1024
const MAX_PREVIEW_PATH_LENGTH = 8192
const MAX_PREVIEW_METADATA_LENGTH = 256

export type PersistedPreviewPanelState = 'open' | 'collapsed'

// Preview tabs exist in three independent visibility scopes. A Session id is the file's owner
// (lineage, uploads, PDF bindings); the scope is where the tab may be shown. Keeping these separate
// is what prevents one conversation's tabs from appearing in another conversation.
export type PersistedPreviewScope =
  { kind: 'project' } | { kind: 'session'; sessionId: string } | { kind: 'draft' }

export const PERSISTED_PROJECT_PREVIEW_SCOPE: PersistedPreviewScope = { kind: 'project' }

export const persistedPreviewScopeKey = (scope: PersistedPreviewScope): string =>
  scope.kind === 'session' ? `session:${scope.sessionId}` : scope.kind

const SHARED_PREVIEW_SESSION_IDS = new Set([
  '__project_files__',
  '__project_library__',
  '__project_compute__',
  '__local_files__',
  '__literature__',
  '__sources__'
])

// Version 1 persisted only owner Session ids. Treat its project-level sentinels as project tools,
// staged draft uploads as the draft scope, and everything else as the owning Session's scope.
export const inferPersistedPreviewScope = (sessionId: string): PersistedPreviewScope => {
  if (sessionId === '.pending') return { kind: 'draft' }
  if (SHARED_PREVIEW_SESSION_IDS.has(sessionId) || sessionId.startsWith('__'))
    return PERSISTED_PROJECT_PREVIEW_SCOPE
  return { kind: 'session', sessionId }
}

const sanitizePreviewScope = (value: unknown, sessionId: string): PersistedPreviewScope => {
  if (!isRecord(value)) return inferPersistedPreviewScope(sessionId)
  if (value.kind === 'project') return PERSISTED_PROJECT_PREVIEW_SCOPE
  if (value.kind === 'draft') return { kind: 'draft' }
  if (value.kind === 'session') {
    const scopeSessionId = asBoundedString(value.sessionId, MAX_PREVIEW_ID_LENGTH)
    return scopeSessionId
      ? { kind: 'session', sessionId: scopeSessionId }
      : inferPersistedPreviewScope(sessionId)
  }
  return inferPersistedPreviewScope(sessionId)
}

// A restorable file preview tab. Mirrors the renderer PreviewFileItem's durable fields (format/source
// are kept as strings here so the shared layer stays free of renderer types; the renderer casts back).
export type PersistedPreviewFileItem = {
  id: string
  sessionId: string
  scope?: PersistedPreviewScope
  title: string
  source?: string
  path: string
  format: string
  name: string
  mimeType?: string
  size?: number
  mtimeMs?: number
  artifactId?: string
  managedFileId?: string
  selectedVersionId?: string
  versionNumber?: number
  originSession?: ProjectFileOriginSession
}

export type PersistedSubagentsPreviewItem = {
  id: string
  sessionId: string
  scope?: PersistedPreviewScope
  title: string
  type: 'tool'
  toolKind: 'subagents'
  selectedAgentFrameId: string
}

export type PersistedPreviewScopeState = {
  activeItemId?: string
  panelState?: PersistedPreviewPanelState
}

export type PersistedPreviewState = {
  version: typeof PREVIEW_STATE_VERSION
  panelState: PersistedPreviewPanelState
  activeItemId?: string
  // The scope that owned `activeItemId` when the snapshot was written. Without it, two Sessions
  // that legitimately preview the same file id cannot restore their independent active tabs.
  activeScopeKey?: string
  // Per-scope tab selection and panel state. Keys use `persistedPreviewScopeKey`.
  scopeState?: Record<string, PersistedPreviewScopeState>
  items: PersistedPreviewFileItem[]
  // Version 1 persisted at most one Session Subagents selection. Version 2 keeps every open
  // Subagents tab here, while `subagents` remains as the first item for backward compatibility.
  subagents?: PersistedSubagentsPreviewItem
  subagentItems?: PersistedSubagentsPreviewItem[]
}

export type PreviewStateSnapshot = {
  state: PersistedPreviewState
  revision: number
}

export type LoadPreviewStateRequest = {
  projectId: string
}

export type SavePreviewStateRequest = {
  projectId: string
  state: PersistedPreviewState
  expectedRevision: number
}

export type SavePreviewStateResult =
  | { status: 'saved'; revision: number }
  | { status: 'conflict'; snapshot: PreviewStateSnapshot | null }

export type DeletePreviewStateRequest = {
  projectId: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asBoundedString = (value: unknown, maxLength: number): string | undefined =>
  typeof value === 'string' && value.length <= maxLength ? value : undefined

const asNonNegativeNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined

const asPositiveInteger = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined

const sanitizeOriginSession = (value: unknown): ProjectFileOriginSession | undefined => {
  if (!isRecord(value)) return undefined
  if (value.state !== 'active' && value.state !== 'deleting' && value.state !== 'deleted') {
    return undefined
  }

  const origin: ProjectFileOriginSession = { state: value.state }
  const title = asBoundedString(value.title, MAX_PREVIEW_LABEL_LENGTH)
  const deletedAt = asBoundedString(value.deletedAt, MAX_PREVIEW_METADATA_LENGTH)
  if (title) origin.title = title
  if (deletedAt) origin.deletedAt = deletedAt
  return origin
}

// Canonical empty state for projects that have never had a preview open.
export const createEmptyPersistedPreviewState = (): PersistedPreviewState => ({
  version: PREVIEW_STATE_VERSION,
  panelState: 'collapsed',
  items: []
})

// Rebuilds a single persisted file item from untrusted data, dropping anything without a usable path.
const sanitizePreviewFileItem = (value: unknown): PersistedPreviewFileItem | undefined => {
  if (!isRecord(value)) return undefined

  const id = asBoundedString(value.id, MAX_PREVIEW_ID_LENGTH)
  const sessionId = asBoundedString(value.sessionId, MAX_PREVIEW_ID_LENGTH)
  const path = asBoundedString(value.path, MAX_PREVIEW_PATH_LENGTH)
  const name = asBoundedString(value.name, MAX_PREVIEW_LABEL_LENGTH)

  if (!id || !sessionId || !path || !name) return undefined

  const item: PersistedPreviewFileItem = {
    id,
    sessionId,
    scope: sanitizePreviewScope(value.scope, sessionId),
    title: asBoundedString(value.title, MAX_PREVIEW_LABEL_LENGTH) ?? name,
    path,
    format: asBoundedString(value.format, MAX_PREVIEW_METADATA_LENGTH) ?? 'unknown',
    name
  }
  const source = asBoundedString(value.source, MAX_PREVIEW_METADATA_LENGTH)
  const mimeType = asBoundedString(value.mimeType, MAX_PREVIEW_METADATA_LENGTH)
  const size = asNonNegativeNumber(value.size)
  const mtimeMs = asNonNegativeNumber(value.mtimeMs)
  const artifactId = asBoundedString(value.artifactId, MAX_PREVIEW_ID_LENGTH)
  const managedFileId = asBoundedString(value.managedFileId, MAX_PREVIEW_ID_LENGTH)
  const selectedVersionId = asBoundedString(value.selectedVersionId, MAX_PREVIEW_ID_LENGTH)
  const versionNumber = asPositiveInteger(value.versionNumber)
  const originSession = sanitizeOriginSession(value.originSession)

  if (source) item.source = source
  if (mimeType) item.mimeType = mimeType
  if (size !== undefined) item.size = size
  if (mtimeMs !== undefined) item.mtimeMs = mtimeMs
  if (artifactId) item.artifactId = artifactId
  if (managedFileId) item.managedFileId = managedFileId
  if (selectedVersionId) item.selectedVersionId = selectedVersionId
  if (versionNumber !== undefined) item.versionNumber = versionNumber
  if (originSession) item.originSession = originSession

  return item
}

const sanitizeSubagentsPreviewItem = (
  value: unknown
): PersistedSubagentsPreviewItem | undefined => {
  if (!isRecord(value) || value.type !== 'tool' || value.toolKind !== 'subagents') {
    return undefined
  }
  const id = asBoundedString(value.id, MAX_PREVIEW_ID_LENGTH)
  const sessionId = asBoundedString(value.sessionId, MAX_PREVIEW_ID_LENGTH)
  const selectedAgentFrameId = asBoundedString(value.selectedAgentFrameId, MAX_PREVIEW_ID_LENGTH)
  if (!id || !sessionId || !selectedAgentFrameId) return undefined
  return {
    id,
    sessionId,
    scope: sanitizePreviewScope(value.scope, sessionId),
    title: asBoundedString(value.title, MAX_PREVIEW_LABEL_LENGTH) ?? 'Subagents',
    type: 'tool',
    toolKind: 'subagents',
    selectedAgentFrameId
  }
}

const sanitizePersistedScopeKey = (value: unknown): string | undefined => {
  if (value === 'project' || value === 'draft') return value
  if (typeof value !== 'string' || !value.startsWith('session:')) return undefined
  const sessionId = value.slice('session:'.length)
  return sessionId.length > 0 && sessionId.length <= MAX_PREVIEW_ID_LENGTH ? value : undefined
}

const previewScopeKeyForItem = (
  item: PersistedPreviewFileItem | PersistedSubagentsPreviewItem
): string => persistedPreviewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))

const sanitizeScopeState = (
  value: unknown,
  items: readonly (PersistedPreviewFileItem | PersistedSubagentsPreviewItem)[]
): Record<string, PersistedPreviewScopeState> | undefined => {
  if (!isRecord(value)) return undefined

  const scopeState: Record<string, PersistedPreviewScopeState> = {}
  for (const [rawKey, rawScopeState] of Object.entries(value)) {
    const scopeKey = sanitizePersistedScopeKey(rawKey)
    if (!scopeKey || !isRecord(rawScopeState)) continue

    const requestedActiveItemId = asBoundedString(rawScopeState.activeItemId, MAX_PREVIEW_ID_LENGTH)
    const activeItemId = requestedActiveItemId
      ? items.find(
          (item) =>
            item.id === requestedActiveItemId &&
            (previewScopeKeyForItem(item) === scopeKey ||
              previewScopeKeyForItem(item) === 'project')
        )?.id
      : undefined
    const panelState =
      rawScopeState.panelState === 'open' || rawScopeState.panelState === 'collapsed'
        ? rawScopeState.panelState
        : undefined

    if (activeItemId || panelState) {
      scopeState[scopeKey] = {
        ...(activeItemId ? { activeItemId } : {}),
        ...(panelState ? { panelState } : {})
      }
    }
  }

  return Object.keys(scopeState).length > 0 ? scopeState : undefined
}

// Produces the only preview-state shape the renderer and main process should consume.
export const normalizePersistedPreviewState = (value: unknown): PersistedPreviewState => {
  if (!isRecord(value)) return createEmptyPersistedPreviewState()

  const serializedItems = Array.isArray(value.items) ? value.items : []
  const serializedSubagentItems = Array.isArray(value.subagentItems) ? value.subagentItems : []
  const fileItems = serializedItems
    .map(sanitizePreviewFileItem)
    .filter((item): item is PersistedPreviewFileItem => !!item)
  // Deduplicate per visibility scope. Two Sessions may legitimately preview the same file id.
  const items = [
    ...new Map(
      fileItems.map((item) => [
        `${persistedPreviewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))}:${item.id}`,
        item
      ])
    ).values()
  ].slice(-MAX_PERSISTED_PREVIEW_ITEMS)
  const subagentItems = [
    ...new Map(
      [
        ...serializedSubagentItems.map(sanitizeSubagentsPreviewItem),
        sanitizeSubagentsPreviewItem(value.subagents),
        ...serializedItems.map(sanitizeSubagentsPreviewItem)
      ]
        .filter((item): item is PersistedSubagentsPreviewItem => !!item)
        .map((item) => [
          `${persistedPreviewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))}:${item.id}`,
          item
        ])
    ).values()
  ]
  const subagents = subagentItems[0]
  const panelState: PersistedPreviewPanelState = value.panelState === 'open' ? 'open' : 'collapsed'
  const requestedActiveItemId = asBoundedString(value.activeItemId, MAX_PREVIEW_ID_LENGTH)
  const requestedActiveScopeKey = sanitizePersistedScopeKey(value.activeScopeKey)
  const scopeState = sanitizeScopeState(value.scopeState, [...items, ...subagentItems])
  // Keep the active id only when it still points at a persisted item.
  const activeItemId =
    requestedActiveItemId &&
    [...items, ...subagentItems].some(
      (item) =>
        item.id === requestedActiveItemId &&
        (!requestedActiveScopeKey ||
          previewScopeKeyForItem(item) === requestedActiveScopeKey ||
          previewScopeKeyForItem(item) === 'project')
    )
      ? requestedActiveItemId
      : undefined
  const activeScopeKey =
    requestedActiveScopeKey &&
    (scopeState?.[requestedActiveScopeKey] !== undefined ||
      [...items, ...subagentItems].some(
        (item) => previewScopeKeyForItem(item) === requestedActiveScopeKey
      ))
      ? requestedActiveScopeKey
      : undefined

  const state: PersistedPreviewState = {
    version: PREVIEW_STATE_VERSION,
    panelState,
    items,
    ...(scopeState ? { scopeState } : {}),
    ...(subagents ? { subagents } : {}),
    ...(subagentItems.length > 0 ? { subagentItems } : {})
  }

  if (activeItemId) state.activeItemId = activeItemId
  if (activeScopeKey) state.activeScopeKey = activeScopeKey

  return state
}

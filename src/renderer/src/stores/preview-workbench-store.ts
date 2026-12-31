import { previewCloseGuards } from './preview-close-guard'
import { create } from 'zustand'

import type { NotebookSessionReference } from '../../../shared/notebook'
import type { ProjectFileOriginSession } from '../../../shared/project-files'
import type { FindingLocator } from '../../../shared/reviewer'
import type { UploadedAttachment } from '../../../shared/uploads'
import { getUploadedAttachmentPath } from '../../../shared/uploads'
import type { PdfReadingPosition, SessionPdfSourceKind } from '../../../shared/session-persistence'
import { validatePdfProseRegions, type PdfProseRegion } from '../../../shared/pdf-text'
import {
  PERSISTED_PROJECT_PREVIEW_SCOPE,
  persistedPreviewScopeKey,
  type PersistedPreviewScope
} from '../../../shared/preview-state'

import { resolvePlanFileProjection } from '../pages/workspace/session-plan/plan-file-projection'
import {
  dialogPreviewGuardScope,
  previewLeaveGuards,
  workbenchPreviewGuardScope
} from './preview-leave-guard'
import { useSessionStore } from './session-store'

const activeWorkbenchGuardScope = (state: PreviewWorkbenchStoreData): string | undefined =>
  workbenchPreviewGuardScope(state.activeProjectId, state.activeItemId, state.activeScopeKey)

export type PreviewScope = PersistedPreviewScope
export const projectPreviewScope = (): PreviewScope => PERSISTED_PROJECT_PREVIEW_SCOPE
export const sessionPreviewScope = (sessionId: string): PreviewScope => ({
  kind: 'session',
  sessionId
})
export const draftPreviewScope = (): PreviewScope => ({ kind: 'draft' })
export const previewScopeKey = (scope: PreviewScope): string => persistedPreviewScopeKey(scope)

// The workspace shows one Session's tabs plus every project-level tool tab. The draft scope covers
// a new conversation before its first send creates a durable Session.
export const activePreviewScope = (selectedSessionId: string | undefined): PreviewScope =>
  selectedSessionId ? sessionPreviewScope(selectedSessionId) : draftPreviewScope()

const SHARED_PREVIEW_SESSION_IDS = new Set([
  '__project_files__',
  '__project_library__',
  '__project_compute__',
  '__local_files__',
  '__literature__',
  '__sources__'
])

export const previewItemScope = (item: PreviewItem): PreviewScope => {
  if (item.scope) return item.scope
  if (
    item.type === 'tool' &&
    (item.toolKind === 'files' || item.toolKind === 'library' || item.toolKind === 'compute')
  )
    return projectPreviewScope()
  if (item.sessionId === '.pending') return draftPreviewScope()
  if (SHARED_PREVIEW_SESSION_IDS.has(item.sessionId) || item.sessionId.startsWith('__'))
    return projectPreviewScope()
  return sessionPreviewScope(item.sessionId)
}

export const previewItemIdentityKey = (
  item: Pick<PreviewItem, 'id' | 'sessionId' | 'scope'> & { type?: PreviewItem['type'] }
): string => `${previewScopeKey(previewItemScope(item as PreviewItem))}\u0000${item.id}`

const isScopeVisible = (itemScope: PreviewScope, activeScope: PreviewScope): boolean =>
  itemScope.kind === 'project' || previewScopeKey(itemScope) === previewScopeKey(activeScope)

export const isPreviewItemVisibleInScope = (
  item: PreviewItem,
  activeScope: PreviewScope
): boolean => isScopeVisible(previewItemScope(item), activeScope)

export const visiblePreviewItems = (
  items: readonly StoredPreviewItem[],
  activeScope: PreviewScope
): StoredPreviewItem[] =>
  items.filter((item) => isScopeVisible(previewItemScope(item), activeScope))

// Resolves the active tab for a visibility scope even before syncActiveScope commits after a
// Session switch. The remembered per-scope id wins only when it still points at a visible tab.
export const activePreviewItemIdForScope = (
  state: Pick<PreviewWorkbenchStoreData, 'items' | 'activeItemId' | 'activeItemIdByScope'>,
  scope: PreviewScope
): string | undefined => {
  const visibleItems = visiblePreviewItems(state.items, scope)
  const scopedActiveId = state.activeItemIdByScope[previewScopeKey(scope)]
  if (scopedActiveId && visibleItems.some((item) => item.id === scopedActiveId)) {
    return scopedActiveId
  }
  return visibleItems.find((item) => item.id === state.activeItemId)?.id ?? visibleItems.at(-1)?.id
}

export type PreviewPanelState = 'open' | 'collapsed'
export type PreviewFileFormat =
  | 'code'
  | 'markdown'
  | 'text'
  | 'json'
  | 'csv'
  | 'fasta'
  | 'html'
  | 'image'
  | 'tiff'
  | 'pdb'
  | 'molecule'
  | 'pdf'
  | 'word'
  | 'spreadsheet'
  | 'presentation'
  | 'unknown'
// Distinguishes generated artifacts from user uploads, notebook inputs, and local ("This computer")
// files when preview readers and header actions differ. 'local' files live outside app storage:
// their path is an absolute filesystem path read via window.api.localFs.
export type PreviewFileSource = 'artifact' | 'upload' | 'notebook-input' | 'literature' | 'local'
export const PROJECT_FILES_PREVIEW_ID = 'tool:project:files'
export const PROJECT_LIBRARY_PREVIEW_ID = 'tool:project:library'
export const PROJECT_COMPUTE_PREVIEW_ID = 'tool:project:compute'
export const sideChatTabId = (sessionId: string): string => `tool:side-chat:${sessionId}`

type PreviewItemBase = {
  id: string
  projectId?: string
  sessionId: string
  // Visibility scope. Omitted inputs are normalized from the owner Session so older callers and
  // persisted data keep working; every stored item always carries an explicit scope.
  scope?: PreviewScope
  title: string
}

export type PreviewFileItem = PreviewItemBase & {
  type: 'file'
  source?: PreviewFileSource
  path: string
  format: PreviewFileFormat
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

// Tool previews share the workbench chrome with files, but keep their own render path.
export type PreviewToolItem = PreviewItemBase & {
  type: 'tool'
  sideChatId?: string
  // A message chip can request a transient Library scope without changing the durable tab format.
  libraryScopeRequest?: { section?: 'inbox'; collectionId?: string; collectionName?: string }
  toolKind?:
    | 'notebook'
    | 'files'
    | 'library'
    | 'compute'
    | 'reviewer'
    | 'plan'
    | 'subagents'
    | 'side-chat'
    | 'replay'
  // A replay tab retains its source when the left-hand discussion selects another Session.
  replaySourceProjectId?: string
  replaySourceSessionId?: string
  replayStepId?: string
  replayBranchId?: string
  replayRevealRequest?: number
  notebook?: NotebookSessionReference
  notebookRunId?: string
  notebookRunFocusRequest?: number
  // Reviewer-specific: which session's reviews to show, which review to select, and the active
  // finding to scroll to.
  reviewerSessionId?: string
  reviewerReviewId?: string
  reviewerActiveFindingId?: string
  planArtifactVersionId?: string
  // Session-scoped Subagents Preview: one stable item owns the selected read-only Agent Frame.
  selectedAgentFrameId?: string
}

export type PreviewSourceItem = PreviewItemBase & {
  type: 'source'
  url: string
}

export type PreviewItem = PreviewFileItem | PreviewToolItem | PreviewSourceItem

export type PendingPdfContextSelection =
  | { kind: 'staged-upload'; attachmentId: string; previewItemId: string }
  | {
      kind: 'version'
      sourceKind: SessionPdfSourceKind
      sourceFileId?: string
      sourceVersionId: string
      previewItemId: string
    }

export const pendingPdfContextBindingId = (selection: PendingPdfContextSelection): string =>
  selection.kind === 'staged-upload'
    ? `staged:${selection.attachmentId}`
    : `version:${selection.sourceKind}:${selection.sourceVersionId}`

export type PendingPdfContext =
  | PendingPdfContextSelection
  | { kind: 'multiple'; selections: readonly PendingPdfContextSelection[] }

export const pendingPdfContextSelections = (
  context: PendingPdfContext | undefined
): readonly PendingPdfContextSelection[] =>
  !context ? [] : context.kind === 'multiple' ? context.selections : [context]

export const createPendingPdfContext = (
  selections: readonly PendingPdfContextSelection[]
): PendingPdfContext | undefined => {
  const unique = [
    ...new Map(
      selections.map((selection) => [pendingPdfContextBindingId(selection), selection])
    ).values()
  ]
  return unique.length > 1 ? { kind: 'multiple', selections: unique } : unique[0]
}

type StoredPreviewItem = PreviewItem & {
  scope: PreviewScope
  createdAt: number
  updatedAt: number
  // Lightweight view selection lives only as long as this tab, outside durable preview state.
  fileViewState?: PreviewFileViewState
}

export type PreviewProvenanceTab =
  'code' | 'sources' | 'reproducibility' | 'execution' | 'messages' | 'environment' | 'review'

export type PreviewFileViewState = {
  provenanceOpen?: boolean
  provenanceTab?: PreviewProvenanceTab
}

// The preview state for a single project. The store keeps the active project's slice at top level and
// stashes inactive projects' slices in `byProject` so switching projects never shows another's tabs.
type PreviewSlice = {
  items: StoredPreviewItem[]
  activeItemId: string | undefined
  panelState: PreviewPanelState
  openRequestVersion: number
  // Runtime mirror of each visibility scope's own active tab and panel state. Without these maps,
  // switching Sessions would reuse the previous Session's active tab or its collapsed state.
  activeScopeKey: string
  activeItemIdByScope: Record<string, string | undefined>
  panelStateByScope: Record<string, PreviewPanelState>
}

// The durable subset restored from persistence when a project is first activated in a session.
export type RestoredPreviewSlice = {
  items?: PreviewItem[]
  activeItemId?: string
  activeScopeKey?: string
  panelState?: PreviewPanelState
  activeItemIdByScope?: Record<string, string | undefined>
  panelStateByScope?: Record<string, PreviewPanelState>
}

type PreviewWorkbenchStoreData = PreviewSlice & {
  activeProjectId: string | undefined
  byProject: Record<string, PreviewSlice>
  // A not-yet-created Session has no durable runtime context. Keep only the staged Upload identity
  // here until first-send finalization turns it into an immutable Session PDF binding.
  pendingPdfContextByProject: Record<string, PendingPdfContext>
  // Upload ids currently attached to the active new-conversation draft, mirrored from the composer
  // controller. A staged-upload pending selection can only finalize through one of these, so
  // link affordances for any other staged upload (e.g. a preview tab whose attachment was removed
  // from the draft) must refuse instead of creating a selection nothing can honor.
  draftStagedUploadIds: string[]
  // Ephemeral viewport state. Only captureSend copies the active value into a durable Message.
  pdfReadingPositionByBindingId: Record<string, PdfReadingPosition>
  // An empty array explicitly requests native order for the next message; absent means unconfigured.
  pdfProseRegionsByBindingId: Record<string, readonly PdfProseRegion[]>
  pdfProseRegionsScope?: string
  // Tool tab currently shown as a large modal instead of inline panel content (files tab only).
  expandedToolItemId: string | null
  // A one-off file preview stays outside the tab list so Files and Global Search can open the same
  // dialog without creating a durable workbench tab.
  fileDialogItem: PreviewFileItem | undefined
}

type PreviewWorkbenchStore = PreviewWorkbenchStoreData & {
  activateProject: (
    projectId: string,
    restored?: RestoredPreviewSlice,
    skipGuard?: boolean,
    applyRestore?: (apply: () => boolean) => boolean
  ) => boolean
  reconcileFinalizedUploads: (uploads: UploadedAttachment[]) => void
  syncActiveScope: (scopeKey: string) => void
  setPendingPdfContext: (projectId: string, selection: PendingPdfContext | undefined) => void
  clearPendingPdfContext: (projectId: string, selection: PendingPdfContextSelection) => void
  setDraftStagedUploadIds: (ids: string[]) => void
  setPdfReadingPosition: (bindingId: string, position: PdfReadingPosition) => void
  clearPdfReadingPosition: (bindingId: string) => void
  setPdfProseRegions: (bindingId: string, regions: readonly PdfProseRegion[]) => void
  clearPdfProseRegions: (bindingId: string) => void
  setPdfProseRegionsScope: (scope: string) => void
  upsertItem: (item: PreviewItem, skipGuard?: boolean) => boolean
  setFileViewState: (
    projectId: string | undefined,
    itemId: string,
    patch: PreviewFileViewState,
    scope?: PreviewScope
  ) => void
  upsertAndActivateItem: (item: PreviewItem) => void
  activateItem: (itemId: string, scope?: PreviewScope) => void
  removeItem: (itemId: string, scope?: PreviewScope) => boolean
  removeOtherItems: (keepItemId: string, keepScope?: PreviewScope) => boolean
  removeSessionItems: (sessionId: string, skipGuard?: boolean) => void
  setToolItemExpanded: (itemId: string | null) => void
  openFileDialog: (item: PreviewFileItem, skipGuard?: boolean) => boolean
  closeFileDialog: (skipGuard?: boolean) => boolean
  openPanel: () => void
  collapsePanel: () => void
  togglePanel: () => void
  syncPanelState: (panelState: PreviewPanelState) => boolean
}

// Creates a fresh transient preview workbench state for the app and isolated tests.
export const createInitialPreviewWorkbenchState = (): PreviewWorkbenchStoreData => ({
  items: [],
  activeItemId: undefined,
  panelState: 'collapsed',
  openRequestVersion: 0,
  activeScopeKey: previewScopeKey(draftPreviewScope()),
  activeItemIdByScope: {},
  panelStateByScope: {},
  activeProjectId: undefined,
  byProject: {},
  pendingPdfContextByProject: {},
  draftStagedUploadIds: [],
  pdfReadingPositionByBindingId: {},
  pdfProseRegionsByBindingId: {},
  pdfProseRegionsScope: undefined,
  expandedToolItemId: null,
  fileDialogItem: undefined
})

// The empty slice a project starts from before any preview tabs are opened.
const createEmptyPreviewSlice = (): PreviewSlice => ({
  items: [],
  activeItemId: undefined,
  // The workbench has no content until the user opens a preview, so it starts collapsed.
  panelState: 'collapsed',
  openRequestVersion: 0,
  activeScopeKey: previewScopeKey(draftPreviewScope()),
  activeItemIdByScope: {},
  panelStateByScope: {}
})

// Preview capabilities are project-scoped. Persisted tabs created before project scope was stored
// are repaired from the owning workbench slice, and callers cannot accidentally omit that scope.
const withProjectScope = (item: PreviewItem, projectId: string | undefined): PreviewItem =>
  (item.type === 'file' || item.type === 'source') && !item.projectId && projectId
    ? { ...item, projectId }
    : item

const withPreviewScope = (item: PreviewItem): PreviewItem & { scope: PreviewScope } => ({
  ...item,
  scope: previewItemScope(item)
})

// Normalizes incoming preview items so callers never persist or manage timestamps themselves.
const createStoredPreviewItem = (
  item: PreviewItem,
  existingItem?: StoredPreviewItem
): StoredPreviewItem => {
  const now = Date.now()
  const sameFile =
    item.type === 'file' &&
    existingItem?.type === 'file' &&
    item.id === existingItem.id &&
    item.projectId === existingItem.projectId &&
    item.sessionId === existingItem.sessionId &&
    (item.source ?? 'artifact') === (existingItem.source ?? 'artifact') &&
    item.artifactId === existingItem.artifactId &&
    (item.managedFileId ?? item.artifactId) ===
      (existingItem.managedFileId ?? existingItem.artifactId) &&
    (item.artifactId || item.managedFileId || item.path === existingItem.path)

  return {
    ...withPreviewScope(item),
    fileViewState: sameFile ? existingItem.fileViewState : undefined,
    createdAt: existingItem?.createdAt ?? now,
    updatedAt: now
  } as StoredPreviewItem
}

const changesActiveFileSelection = (
  state: PreviewWorkbenchStoreData,
  item: PreviewItem
): boolean => {
  if (item.type !== 'file') return false
  const current = state.items.find(
    (candidate): candidate is StoredPreviewItem & PreviewFileItem =>
      candidate.type === 'file' &&
      candidate.id === state.activeItemId &&
      isItemVisibleInScope(candidate, state.activeScopeKey)
  )
  if (!current || previewItemIdentityKey(current) !== previewItemIdentityKey(item)) return false
  return Boolean(
    current.path !== item.path ||
    current.selectedVersionId !== item.selectedVersionId ||
    current.managedFileId !== item.managedFileId
  )
}

const upsertPreviewItem = (
  state: PreviewWorkbenchStoreData,
  item: PreviewItem
): Pick<PreviewWorkbenchStoreData, 'items' | 'activeItemId'> => {
  const scopedItem = withPreviewScope(withProjectScope(item, state.activeProjectId))
  const identity = previewItemIdentityKey(scopedItem)
  const existingIndex = state.items.findIndex(
    (previewItem) => previewItemIdentityKey(previewItem) === identity
  )
  if (existingIndex === -1) {
    const activeScope = state.activeScopeKey
    const hasActiveItem = state.items.some((previewItem) => {
      const scope = previewItemScope(previewItem)
      return (
        previewItem.id === state.activeItemId &&
        (scope.kind === 'project' || previewScopeKey(scope) === activeScope)
      )
    })
    const visibleItemScope = previewScopeKey(scopedItem.scope)
    const activatesNewItem =
      !hasActiveItem && (visibleItemScope === activeScope || scopedItem.scope.kind === 'project')
    return {
      items: [...state.items, createStoredPreviewItem(scopedItem)],
      activeItemId: hasActiveItem
        ? state.activeItemId
        : activatesNewItem
          ? scopedItem.id
          : state.activeItemId
    }
  }
  return {
    items: state.items.map((previewItem, index) =>
      index === existingIndex ? createStoredPreviewItem(scopedItem, previewItem) : previewItem
    ),
    activeItemId: state.activeItemId
  }
}

// Rebuilds a project's live slice from its persisted durable subset, repairing a dangling active tab.
const restoredToSlice = (restored: RestoredPreviewSlice, projectId: string): PreviewSlice => {
  const items = (restored.items ?? []).map((item) =>
    createStoredPreviewItem(withProjectScope(item, projectId))
  )
  const restoredActive = items.find(
    (item) =>
      item.id === restored.activeItemId &&
      (!restored.activeScopeKey ||
        item.scope.kind === 'project' ||
        previewScopeKey(item.scope) === restored.activeScopeKey)
  )
  const activeItemId = restoredActive?.id ?? items[0]?.id
  const activeScopeKey =
    restored.activeScopeKey ??
    (restoredActive
      ? previewScopeKey(restoredActive.scope)
      : items[0]
        ? previewScopeKey(items[0].scope)
        : previewScopeKey(draftPreviewScope()))
  const activeItemIdByScope =
    restored.activeItemIdByScope ?? (activeItemId ? { [activeScopeKey]: activeItemId } : {})
  const panelStateByScope =
    restored.panelStateByScope ??
    (restored.panelState ? { [activeScopeKey]: restored.panelState } : {})

  return {
    items,
    activeItemId,
    // A project without a durable preview must not open an empty column. An explicit saved
    // `open` still wins because it records the user's own choice.
    panelState: restored.panelState ?? 'collapsed',
    openRequestVersion: 0,
    activeScopeKey,
    activeItemIdByScope,
    panelStateByScope
  }
}

// Persistence owns file tabs and the Session-scoped Subagents selection. Other tool tabs are
// reconstructed by their runtime owners and must survive a durable snapshot refresh.
const isDurablePreviewItem = (item: PreviewItem): boolean =>
  item.type === 'file' || (item.type === 'tool' && item.toolKind === 'subagents')

const mergeRestoredPreviewSlice = (
  current: PreviewSlice,
  restored: RestoredPreviewSlice,
  projectId: string,
  pendingReading: PendingPdfContext | undefined
): PreviewSlice => {
  const authoritative = restoredToSlice(restored, projectId)
  const authoritativeIds = new Set(authoritative.items.map((item) => previewItemIdentityKey(item)))
  // Reading can start before Workspace mounts its persistence hook. Those live draft PDFs
  // must survive an older snapshot, just like runtime-owned tool tabs.
  const pendingIds = new Set(
    pendingPdfContextSelections(pendingReading).map((item) => item.previewItemId)
  )
  const runtimeItems = current.items.filter(
    (item) =>
      pendingIds.has(item.id) ||
      (!isDurablePreviewItem(item) && !authoritativeIds.has(previewItemIdentityKey(item)))
  )
  const runtimeIds = new Set(runtimeItems.map((item) => previewItemIdentityKey(item)))
  const activeRuntimeItem = runtimeItems.some((item) => {
    const scope = previewItemScope(item)
    return (
      item.id === current.activeItemId &&
      (scope.kind === 'project' || previewScopeKey(scope) === current.activeScopeKey)
    )
  })
  // Persistence is authoritative for durable tabs. Only a runtime-owned selection (for example a
  // staged PDF or a tool tab) survives the snapshot, because its owner will not rehydrate it.
  const activeItemIdByScope = { ...authoritative.activeItemIdByScope }
  const panelStateByScope = { ...authoritative.panelStateByScope }
  for (const [scopeKey, itemId] of Object.entries(current.activeItemIdByScope)) {
    if (
      itemId &&
      runtimeItems.some((item) => item.id === itemId && isItemVisibleInScope(item, scopeKey))
    ) {
      activeItemIdByScope[scopeKey] = itemId
      panelStateByScope[scopeKey] = current.panelStateByScope[scopeKey] ?? current.panelState
    }
  }
  if (activeRuntimeItem) {
    activeItemIdByScope[current.activeScopeKey] = current.activeItemId
    panelStateByScope[current.activeScopeKey] = current.panelState
  }
  const mergedItems = [
    ...authoritative.items
      .filter((item) => !runtimeIds.has(previewItemIdentityKey(item)))
      .map((item) =>
        createStoredPreviewItem(
          item,
          current.items.find(
            (previous) => previewItemIdentityKey(previous) === previewItemIdentityKey(item)
          )
        )
      ),
    ...runtimeItems
  ]
  const sessionSelectionSettled = Boolean(useSessionStore.getState().selectedSessionId)
  const hasVisibleItems = mergedItems.some((item) =>
    isItemVisibleInScope(item, current.activeScopeKey)
  )
  const activeItemId = resolveActiveItemIdForScope(
    mergedItems,
    current.activeScopeKey,
    activeRuntimeItem
      ? current.activeItemId
      : (activeItemIdByScope[current.activeScopeKey] ?? authoritative.activeItemId),
    // Before the Session selection settles, persist the saved active tab as a startup placeholder.
    // Once a Session is selected, a hidden Session's remembered tab must never become this scope's
    // active tab, or the panel renders empty while pointing at an invisible item.
    !sessionSelectionSettled
  )
  if (activeItemId) activeItemIdByScope[current.activeScopeKey] = activeItemId
  else delete activeItemIdByScope[current.activeScopeKey]
  const collapsesForInvisibleItems =
    mergedItems.length > 0 && !hasVisibleItems && sessionSelectionSettled
  if (collapsesForInvisibleItems) panelStateByScope[current.activeScopeKey] = 'collapsed'

  return {
    ...authoritative,
    items: mergedItems,
    activeItemId,
    activeScopeKey: current.activeScopeKey,
    activeItemIdByScope,
    panelStateByScope,
    panelState: collapsesForInvisibleItems
      ? 'collapsed'
      : (panelStateByScope[current.activeScopeKey] ?? authoritative.panelState),
    openRequestVersion: current.openRequestVersion
  }
}

let notebookRunFocusRequest = 0

// Builds the stable preview tab identity for the notebook attached to one chat session.
const createNotebookPreviewItem = (
  notebook: NotebookSessionReference,
  runId?: string
): PreviewToolItem => ({
  id: `tool:${notebook.sessionId}:notebook`,
  sessionId: notebook.sessionId,
  scope: sessionPreviewScope(notebook.sessionId),
  type: 'tool',
  toolKind: 'notebook',
  title: 'Notebook',
  notebook,
  ...(runId ? { notebookRunId: runId, notebookRunFocusRequest: ++notebookRunFocusRequest } : {})
})

const createSessionPlanPreviewItem = (
  sessionId: string,
  projectId: string,
  artifactVersionId?: string
): PreviewToolItem => ({
  id: `tool:${sessionId}:plan${artifactVersionId ? `:${artifactVersionId}` : ''}`,
  projectId,
  sessionId,
  scope: sessionPreviewScope(sessionId),
  type: 'tool',
  toolKind: 'plan',
  title: 'Session Plan',
  ...(artifactVersionId ? { planArtifactVersionId: artifactVersionId } : {})
})

// Opening a saved Plan artifact file from any file entry point activates the Session Plan tool
// tab — the same version-scoped tab the in-chat "view plan" entries use — so one Plan stays one
// tab and keeps its approval and step-status surface. Files without a matching stored projection
// (archived Session, pruned plan history) stay file previews; the JSON renderer shows the
// document there.
const redirectPlanArtifactFileItem = (item: PreviewItem): PreviewItem => {
  if (item.type !== 'file' || item.format !== 'json' || !item.selectedVersionId) return item
  const session = useSessionStore
    .getState()
    .sessions.find((candidate) => candidate.id === item.sessionId)
  if (!session?.projectId) return item
  if (!resolvePlanFileProjection(session, item.selectedVersionId)) return item
  return createSessionPlanPreviewItem(item.sessionId, session.projectId, item.selectedVersionId)
}

const createSessionSubagentsPreviewItem = (
  sessionId: string,
  projectId: string | undefined,
  selectedAgentFrameId: string
): PreviewToolItem => ({
  id: `tool:${sessionId}:subagents`,
  ...(projectId ? { projectId } : {}),
  sessionId,
  scope: sessionPreviewScope(sessionId),
  type: 'tool',
  toolKind: 'subagents',
  title: 'Subagents',
  selectedAgentFrameId
})

// Builds the stable project-level preview tab that owns the file library surface.
const createProjectFilesPreviewItem = (): PreviewToolItem => ({
  id: PROJECT_FILES_PREVIEW_ID,
  sessionId: '__project_files__',
  scope: projectPreviewScope(),
  type: 'tool',
  toolKind: 'files',
  title: 'Files'
})

const createProjectLibraryPreviewItem = (
  libraryScopeRequest?: PreviewToolItem['libraryScopeRequest']
): PreviewToolItem => ({
  id: PROJECT_LIBRARY_PREVIEW_ID,
  sessionId: '__project_library__',
  scope: projectPreviewScope(),
  type: 'tool',
  toolKind: 'library',
  title: 'Library',
  ...(libraryScopeRequest ? { libraryScopeRequest } : {})
})

const createProjectComputePreviewItem = (): PreviewToolItem => ({
  id: PROJECT_COMPUTE_PREVIEW_ID,
  sessionId: '__project_compute__',
  scope: projectPreviewScope(),
  type: 'tool',
  toolKind: 'compute',
  title: 'Compute'
})

// Input for opening the Session reviewer panel; findingId/locator determine scroll position.
export type SessionReviewerPreviewInput = {
  sessionId: string
  scope?: PreviewScope
  reviewId: string
  findingId: string | undefined
  locator: FindingLocator | undefined
}

// Builds a stable preview tab for the Session reviewer panel scoped to one session. The id is
// session-scoped so "Go to transcript" from any card in the same session reuses the same tab.
const createSessionReviewerPreviewItem = (input: SessionReviewerPreviewInput): PreviewToolItem => ({
  id: `tool:${input.sessionId}:reviewer`,
  sessionId: input.sessionId,
  scope: input.scope ?? sessionPreviewScope(input.sessionId),
  type: 'tool',
  toolKind: 'reviewer',
  title: 'Session Reviewer',
  reviewerSessionId: input.sessionId,
  reviewerReviewId: input.reviewId,
  reviewerActiveFindingId: input.findingId
})

// Chooses a stable fallback tab when the active preview item is removed.
const getRepairedActiveItemId = (
  items: StoredPreviewItem[],
  removedIndex: number
): string | undefined => {
  if (items.length === 0) return undefined

  return items[Math.min(removedIndex, items.length - 1)]?.id
}

// Updates matching upload tabs while preserving array identity when no item changes.
const reconcileUploadPreviewItems = (
  items: StoredPreviewItem[],
  uploadByPreviewId: Map<string, UploadedAttachment>,
  updatedAt: number
): StoredPreviewItem[] => {
  let changed = false
  const reconciledItems = items.map((item) => {
    if (item.type !== 'file' || item.source !== 'upload') return item

    const upload = uploadByPreviewId.get(item.id)
    if (!upload) return item
    const path = getUploadedAttachmentPath(upload, item.projectId)
    const itemScope = previewItemScope(item)
    const nextScope =
      itemScope.kind === 'draft' && upload.sessionId !== '.pending'
        ? sessionPreviewScope(upload.sessionId)
        : itemScope
    if (
      path === item.path &&
      upload.sessionId === item.sessionId &&
      previewScopeKey(nextScope) === previewScopeKey(itemScope)
    )
      return item

    changed = true
    return { ...item, sessionId: upload.sessionId, scope: nextScope, path, updatedAt }
  })

  return changed ? reconciledItems : items
}

const resolveActiveItemIdForScope = (
  items: readonly StoredPreviewItem[],
  scopeKey: string,
  requestedItemId: string | undefined,
  allowHiddenFallback = true
): string | undefined => {
  const scopeItems = items.filter((item) => previewScopeKey(previewItemScope(item)) === scopeKey)
  const visibleItems = items.filter((item) => {
    const scope = previewItemScope(item)
    return scope.kind === 'project' || previewScopeKey(scope) === scopeKey
  })
  const requestedAny = requestedItemId
    ? items.find((item) => item.id === requestedItemId)
    : undefined
  const requested = requestedAny
    ? visibleItems.find((item) => item.id === requestedAny.id)
    : undefined
  if (requested) return requested.id
  // A project can be restored before its Session selection settles. Keep the persisted active tab
  // instead of dropping it while there are no visible tabs in this scope yet.
  if (visibleItems.length === 0) {
    return allowHiddenFallback ? (requestedAny?.id ?? items.at(-1)?.id) : undefined
  }

  const projectItems = items.filter((item) => previewItemScope(item).kind === 'project')
  return scopeItems.at(-1)?.id ?? projectItems.at(-1)?.id
}

const scopeSliceToSelection = (slice: PreviewSlice): PreviewSlice => {
  const selectedSessionId = useSessionStore.getState().selectedSessionId
  const activeScopeKey = previewScopeKey(activePreviewScope(selectedSessionId))
  const activeItemId = resolveActiveItemIdForScope(
    slice.items,
    activeScopeKey,
    slice.activeItemIdByScope[activeScopeKey] ??
      (slice.activeScopeKey === activeScopeKey ? slice.activeItemId : undefined),
    // Keep the saved active tab only until the Session selection settles. A known Session must
    // not inherit another Session's hidden tab during restore.
    !selectedSessionId
  )
  const activeItemIdByScope = { ...slice.activeItemIdByScope }
  if (activeItemId) activeItemIdByScope[activeScopeKey] = activeItemId
  else delete activeItemIdByScope[activeScopeKey]
  const panelStateByScope = { ...slice.panelStateByScope }
  const collapsesForInvisibleItems =
    !activeItemId && slice.items.length > 0 && Boolean(selectedSessionId)
  if (collapsesForInvisibleItems) panelStateByScope[activeScopeKey] = 'collapsed'
  const panelState = collapsesForInvisibleItems
    ? 'collapsed'
    : (panelStateByScope[activeScopeKey] ?? (slice.panelState === 'open' ? 'open' : 'collapsed'))

  return {
    ...slice,
    activeScopeKey,
    activeItemId,
    activeItemIdByScope,
    panelStateByScope,
    panelState
  }
}

const isItemVisibleInScope = (item: PreviewItem, scopeKey: string): boolean => {
  const scope = previewItemScope(item)
  return scope.kind === 'project' || previewScopeKey(scope) === scopeKey
}

const resolveStoredPreviewItem = (
  state: Pick<PreviewWorkbenchStoreData, 'items' | 'activeScopeKey'>,
  itemId: string,
  scope?: PreviewScope
): StoredPreviewItem | undefined => {
  const candidates = state.items.filter((item) => item.id === itemId)
  if (candidates.length === 0) return undefined
  if (scope) {
    const scopeKey = previewScopeKey(scope)
    return (
      candidates.find((item) => previewScopeKey(previewItemScope(item)) === scopeKey) ??
      candidates.find((item) => previewItemScope(item).kind === 'project')
    )
  }
  return (
    candidates.find((item) => previewScopeKey(previewItemScope(item)) === state.activeScopeKey) ??
    candidates.find((item) => previewItemScope(item).kind === 'project') ??
    candidates[0]
  )
}

const previewItemBelongsToSession = (item: PreviewItem, sessionId: string): boolean => {
  const scope = previewItemScope(item)
  return (
    (scope.kind === 'session' && scope.sessionId === sessionId) ||
    (scope.kind === 'draft' && item.sessionId === sessionId)
  )
}

const pruneSessionFromSlice = (slice: PreviewSlice, sessionId: string): PreviewSlice => {
  const visibleItemsBefore = slice.items.filter((item) =>
    isItemVisibleInScope(item, slice.activeScopeKey)
  )
  const firstRemovedVisibleIndex = visibleItemsBefore.findIndex((item) =>
    previewItemBelongsToSession(item, sessionId)
  )
  if (!slice.items.some((item) => previewItemBelongsToSession(item, sessionId))) return slice

  const removedSessionScopeKeys = new Set(
    slice.items
      .filter((item) => previewItemBelongsToSession(item, sessionId))
      .flatMap((item) => {
        const scope = previewItemScope(item)
        return scope.kind === 'session' ? [previewScopeKey(scope)] : []
      })
  )
  const items = slice.items.filter((item) => !previewItemBelongsToSession(item, sessionId))
  const visibleItems = items.filter((item) => isItemVisibleInScope(item, slice.activeScopeKey))
  const activeItemId = visibleItems.some((item) => item.id === slice.activeItemId)
    ? slice.activeItemId
    : (getRepairedActiveItemId(visibleItems, firstRemovedVisibleIndex) ?? visibleItems.at(-1)?.id)
  const activeItemIdByScope = { ...slice.activeItemIdByScope }
  if (activeItemId) activeItemIdByScope[slice.activeScopeKey] = activeItemId
  else delete activeItemIdByScope[slice.activeScopeKey]
  const panelStateByScope = { ...slice.panelStateByScope }
  for (const scopeKey of removedSessionScopeKeys) {
    delete activeItemIdByScope[scopeKey]
    delete panelStateByScope[scopeKey]
  }
  if (visibleItems.length === 0) panelStateByScope[slice.activeScopeKey] = 'collapsed'

  return {
    ...slice,
    items,
    activeItemId,
    activeItemIdByScope,
    panelState: visibleItems.length > 0 ? slice.panelState : 'collapsed',
    panelStateByScope
  }
}

export const usePreviewWorkbenchStore = create<PreviewWorkbenchStore>((set, get) => ({
  ...createInitialPreviewWorkbenchState(),

  setFileViewState: (projectId, itemId, patch, scope) => {
    set((state) => {
      const slice =
        state.activeProjectId === projectId
          ? state
          : projectId
            ? state.byProject[projectId]
            : undefined
      const candidates = slice?.items.filter(
        (candidate) => candidate.id === itemId && candidate.type === 'file'
      )
      const item = scope
        ? (candidates?.find(
            (candidate) => previewScopeKey(previewItemScope(candidate)) === previewScopeKey(scope)
          ) ?? candidates?.find((candidate) => previewItemScope(candidate).kind === 'project'))
        : (candidates?.find(
            (candidate) => previewScopeKey(previewItemScope(candidate)) === slice?.activeScopeKey
          ) ?? candidates?.[0])
      if (!slice || !item) return state
      const fileViewState = { ...item.fileViewState, ...patch }
      if (
        fileViewState.provenanceOpen === item.fileViewState?.provenanceOpen &&
        fileViewState.provenanceTab === item.fileViewState?.provenanceTab
      )
        return state
      const items = slice.items.map((candidate) =>
        candidate === item ? { ...item, fileViewState } : candidate
      )
      return state.activeProjectId === projectId
        ? { items }
        : { byProject: { ...state.byProject, [projectId!]: { ...slice, items } } }
    })
  },

  // Switches the visible preview slice to a project's own tabs, stashing the outgoing project's slice
  // so returning to it restores its tabs. `restored` replaces the durable subset with authoritative
  // persistence while retaining runtime-owned tool tabs.
  activateProject: (projectId, restored, skipGuard = false, applyRestore = (apply) => apply()) => {
    const initial = get()
    // Deferred restore callbacks must not overwrite a later tab action or another restore.
    let expected = initial
    const activate = (): boolean => {
      const current = get()
      if (
        restored &&
        (current.activeProjectId !== expected.activeProjectId ||
          current.items !== expected.items ||
          current.activeItemId !== expected.activeItemId ||
          current.panelState !== expected.panelState ||
          current.openRequestVersion !== expected.openRequestVersion ||
          current.byProject[projectId] !== expected.byProject[projectId])
      )
        return false
      return applyRestore(() => {
        set((state) => {
          if (state.activeProjectId === projectId) {
            if (!restored) return state

            const targetSlice = scopeSliceToSelection(
              mergeRestoredPreviewSlice(
                state,
                restored,
                projectId,
                state.pendingPdfContextByProject[projectId]
              )
            )
            const expandedToolItemId = targetSlice.items.some(
              (item) => item.id === state.expandedToolItemId && !isDurablePreviewItem(item)
            )
              ? state.expandedToolItemId
              : null

            return {
              ...targetSlice,
              expandedToolItemId,
              fileDialogItem: state.fileDialogItem
            }
          }

          const byProject = { ...state.byProject }

          if (state.activeProjectId) {
            byProject[state.activeProjectId] = {
              items: state.items,
              activeItemId: state.activeItemId,
              panelState: state.panelState,
              openRequestVersion: state.openRequestVersion,
              activeScopeKey: state.activeScopeKey,
              activeItemIdByScope: state.activeItemIdByScope,
              panelStateByScope: state.panelStateByScope
            }
          }

          const cachedSlice = byProject[projectId]
          const targetSlice = scopeSliceToSelection(
            restored
              ? mergeRestoredPreviewSlice(
                  cachedSlice ?? createEmptyPreviewSlice(),
                  restored,
                  projectId,
                  state.pendingPdfContextByProject[projectId]
                )
              : (cachedSlice ?? createEmptyPreviewSlice())
          )

          // The active slice lives at top level, never duplicated in the stash.
          delete byProject[projectId]

          // The expanded files surface is tied to the outgoing project's workbench layout.
          return {
            ...targetSlice,
            panelState: targetSlice.panelState,
            activeProjectId: projectId,
            byProject,
            expandedToolItemId: null,
            fileDialogItem:
              state.fileDialogItem?.projectId === projectId ? state.fileDialogItem : undefined
          }
        })
        return true
      })
    }
    if (!skipGuard && initial.activeProjectId === projectId && restored) {
      const target = mergeRestoredPreviewSlice(
        initial,
        restored,
        projectId,
        initial.pendingPdfContextByProject[projectId]
      )
      const currentFile = initial.items.find(
        (item) =>
          item.id === initial.activeItemId &&
          item.type === 'file' &&
          isItemVisibleInScope(item, initial.activeScopeKey)
      )
      const currentFileKey = currentFile ? previewItemIdentityKey(currentFile) : undefined
      const targetActive = target.items.find(
        (item) =>
          item.id === target.activeItemId && isItemVisibleInScope(item, target.activeScopeKey)
      )
      const nextFile = currentFileKey
        ? target.items.find((item) => previewItemIdentityKey(item) === currentFileKey)
        : undefined
      const leavesFile =
        currentFile?.type === 'file' &&
        (!targetActive ||
          previewItemIdentityKey(targetActive) !== currentFileKey ||
          target.panelState !== initial.panelState ||
          nextFile?.type !== 'file' ||
          nextFile.source !== currentFile.source ||
          nextFile.managedFileId !== currentFile.managedFileId ||
          nextFile.artifactId !== currentFile.artifactId ||
          nextFile.selectedVersionId !== currentFile.selectedVersionId ||
          (!currentFile.managedFileId && nextFile.path !== currentFile.path))
      const restoreApproved = previewLeaveGuards.request(
        activeWorkbenchGuardScope(initial),
        activate
      )
      if (leavesFile && !restoreApproved) {
        // Merge remote changes outside the dirty file without replacing its editor or selection.
        applyRestore(() => {
          set({
            ...target,
            items: [
              ...target.items.filter((item) => previewItemIdentityKey(item) !== currentFileKey),
              currentFile
            ],
            activeItemId: initial.activeItemId,
            activeItemIdByScope: {
              ...target.activeItemIdByScope,
              [initial.activeScopeKey]: initial.activeItemId
            },
            panelState: initial.panelState
          })
          return true
        })
        expected = get()
        return false
      }
      if (leavesFile) return true
    }
    return initial.activeProjectId !== projectId && !skipGuard
      ? previewLeaveGuards.request(activeWorkbenchGuardScope(initial), activate)
      : activate()
  },

  // Switches the visible Session/draft scope inside the current project. Project-level tool tabs
  // remain visible, while each Session keeps its own active tab and panel state.
  syncActiveScope: (scopeKey) => {
    set((state) => {
      if (state.activeScopeKey === scopeKey) return state

      const activeItemIdByScope = { ...state.activeItemIdByScope }
      const panelStateByScope = { ...state.panelStateByScope }
      const previousActive = state.items.find(
        (item) => item.id === state.activeItemId && isItemVisibleInScope(item, state.activeScopeKey)
      )
      if (previousActive) activeItemIdByScope[state.activeScopeKey] = previousActive.id
      panelStateByScope[state.activeScopeKey] = state.panelState

      const activeItemId = resolveActiveItemIdForScope(
        state.items,
        scopeKey,
        activeItemIdByScope[scopeKey],
        false
      )
      const hasVisibleItem = Boolean(activeItemId)
      const nextPanelState: PreviewPanelState = !hasVisibleItem
        ? 'collapsed'
        : (panelStateByScope[scopeKey] ?? (state.panelState === 'open' ? 'open' : 'collapsed'))
      if (activeItemId) activeItemIdByScope[scopeKey] = activeItemId
      else delete activeItemIdByScope[scopeKey]
      if (!hasVisibleItem) panelStateByScope[scopeKey] = 'collapsed'

      const expandedToolItemId =
        state.expandedToolItemId &&
        state.items.some(
          (item) => item.id === state.expandedToolItemId && isItemVisibleInScope(item, scopeKey)
        )
          ? state.expandedToolItemId
          : null
      const fileDialogItem =
        state.fileDialogItem && isItemVisibleInScope(state.fileDialogItem, scopeKey)
          ? state.fileDialogItem
          : undefined

      return {
        activeScopeKey: scopeKey,
        activeItemIdByScope,
        panelStateByScope,
        activeItemId,
        panelState: nextPanelState,
        openRequestVersion:
          nextPanelState === 'open' && state.panelState !== 'open'
            ? state.openRequestVersion + 1
            : state.openRequestVersion,
        expandedToolItemId,
        fileDialogItem
      }
    })
  },

  // Repairs already-open upload tabs after staged files move into their permanent session folder.
  reconcileFinalizedUploads: (uploads) => {
    if (uploads.length === 0) return

    const uploadByPreviewId = new Map(uploads.map((upload) => [`upload:${upload.id}`, upload]))
    const updatedAt = Date.now()
    const current = get()
    const activeItem = current.items.find(
      (item) =>
        item.id === current.activeItemId && isItemVisibleInScope(item, current.activeScopeKey)
    )
    const activeUpload =
      activeItem?.type === 'file' && activeItem.source === 'upload'
        ? uploadByPreviewId.get(activeItem.id)
        : undefined
    const reconcile = (
      activeUploadByPreviewId: Map<string, UploadedAttachment>,
      stashedUploadByPreviewId = activeUploadByPreviewId
    ): void =>
      set((state) => {
        const items = reconcileUploadPreviewItems(state.items, activeUploadByPreviewId, updatedAt)
        let byProject = state.byProject

        // Repair inactive project slices too without creating tabs for uploads never opened by users.
        for (const [projectId, slice] of Object.entries(state.byProject)) {
          const reconciledItems = reconcileUploadPreviewItems(
            slice.items,
            stashedUploadByPreviewId,
            updatedAt
          )
          if (reconciledItems === slice.items) continue

          if (byProject === state.byProject) byProject = { ...state.byProject }
          byProject[projectId] = { ...slice, items: reconciledItems }
        }

        if (items === state.items && byProject === state.byProject) return state

        return { items, byProject }
      })
    const activeUploadChanges =
      activeItem?.type === 'file' &&
      activeUpload &&
      (getUploadedAttachmentPath(activeUpload, activeItem.projectId) !== activeItem.path ||
        activeUpload.sessionId !== activeItem.sessionId)
    if (activeUploadChanges && activeUpload) {
      // A dirty active upload may keep its staged path until discard is confirmed. Other visible
      // tabs and inactive project slices are not protected by that draft and must reconcile now.
      const unprotectedActiveUploads = new Map(uploadByPreviewId)
      unprotectedActiveUploads.delete(activeItem.id)
      reconcile(unprotectedActiveUploads, uploadByPreviewId)

      const protectedUpload = new Map([[activeItem.id, activeUpload]])
      previewLeaveGuards.request(activeWorkbenchGuardScope(current), () =>
        reconcile(protectedUpload)
      )
      return
    }
    reconcile(uploadByPreviewId)
  },

  setPendingPdfContext: (projectId, selection) => {
    set((state) => {
      const current = state.pendingPdfContextByProject[projectId]
      if (JSON.stringify(current) === JSON.stringify(selection)) return state
      const pendingPdfContextByProject = { ...state.pendingPdfContextByProject }
      if (selection) pendingPdfContextByProject[projectId] = selection
      else delete pendingPdfContextByProject[projectId]
      return { pendingPdfContextByProject }
    })
  },

  clearPendingPdfContext: (projectId, selection) => {
    set((state) => {
      const current = pendingPdfContextSelections(state.pendingPdfContextByProject[projectId])
      const remaining = current.filter(
        (entry) => JSON.stringify(entry) !== JSON.stringify(selection)
      )
      if (remaining.length === current.length) return state
      const pendingPdfContextByProject = { ...state.pendingPdfContextByProject }
      const context = createPendingPdfContext(remaining)
      if (context) pendingPdfContextByProject[projectId] = context
      else delete pendingPdfContextByProject[projectId]
      return { pendingPdfContextByProject }
    })
  },

  setDraftStagedUploadIds: (ids) => {
    set((state) => {
      const current = state.draftStagedUploadIds
      if (current.length === ids.length && current.every((id, index) => id === ids[index])) {
        return state
      }
      return { draftStagedUploadIds: ids }
    })
  },

  setPdfReadingPosition: (bindingId, position) => {
    set((state) => {
      const current = state.pdfReadingPositionByBindingId[bindingId]
      if (current?.pageNumber === position.pageNumber && current.pageCount === position.pageCount) {
        return state
      }
      return {
        pdfReadingPositionByBindingId: {
          ...state.pdfReadingPositionByBindingId,
          [bindingId]: position
        }
      }
    })
  },

  clearPdfReadingPosition: (bindingId) => {
    set((state) => {
      if (
        !state.pdfReadingPositionByBindingId[bindingId] &&
        !state.pdfProseRegionsByBindingId[bindingId]
      )
        return state
      const pdfReadingPositionByBindingId = { ...state.pdfReadingPositionByBindingId }
      const pdfProseRegionsByBindingId = { ...state.pdfProseRegionsByBindingId }
      delete pdfReadingPositionByBindingId[bindingId]
      delete pdfProseRegionsByBindingId[bindingId]
      return { pdfReadingPositionByBindingId, pdfProseRegionsByBindingId }
    })
  },

  setPdfProseRegions: (bindingId, regions) => {
    if (regions.length) validatePdfProseRegions(regions)
    set((state) => ({
      pdfProseRegionsByBindingId: {
        ...state.pdfProseRegionsByBindingId,
        [bindingId]: regions.map((region) => ({ ...region }))
      }
    }))
  },

  clearPdfProseRegions: (bindingId) => get().setPdfProseRegions(bindingId, []),

  setPdfProseRegionsScope: (scope) => {
    set((state) =>
      state.pdfProseRegionsScope === scope
        ? state
        : {
            pdfProseRegionsScope: scope,
            pdfProseRegionsByBindingId: {}
          }
    )
  },

  // Inserts a preview item or refreshes the existing tab without changing focus.
  upsertItem: (item, skipGuard = false) => {
    const upsert = (): true => {
      set((state) => upsertPreviewItem(state, item))
      return true
    }
    return changesActiveFileSelection(get(), item) && !skipGuard
      ? previewLeaveGuards.request(activeWorkbenchGuardScope(get()), upsert)
      : upsert()
  },

  // Opens the panel and activates the item for first-time preview requests.
  upsertAndActivateItem: (item) => {
    const activeItem = redirectPlanArtifactFileItem(item)
    const current = get()
    const itemScope = previewItemScope(activeItem)
    const itemScopeKey = previewScopeKey(itemScope)
    const selectedSessionId = useSessionStore.getState().selectedSessionId
    const currentScopeKey = previewScopeKey(activePreviewScope(selectedSessionId))
    const activatesInCurrentScope =
      !selectedSessionId || itemScope.kind === 'project' || itemScopeKey === currentScopeKey
    const upsertAndActivate = (): void =>
      set((state) => {
        const updated = upsertPreviewItem(state, activeItem)
        if (!activatesInCurrentScope) return updated
        // The Session selection can commit one render before syncActiveScope. Record the
        // destination scope so an immediately opened preview is not hidden as collapsed.
        const activeItemIdByScope = {
          ...state.activeItemIdByScope,
          [currentScopeKey]: activeItem.id
        }
        return {
          ...updated,
          activeItemId: activeItem.id,
          activeItemIdByScope,
          panelState: 'open',
          panelStateByScope: { ...state.panelStateByScope, [currentScopeKey]: 'open' },
          openRequestVersion: state.openRequestVersion + 1
        }
      })
    if (
      activatesInCurrentScope &&
      (changesActiveFileSelection(current, activeItem) ||
        (current.activeItemId !== undefined && current.activeItemId !== activeItem.id))
    ) {
      previewLeaveGuards.request(activeWorkbenchGuardScope(current), upsertAndActivate)
      return
    }
    upsertAndActivate()
  },

  // Moves focus only to an item that is still present in the preview list.
  activateItem: (itemId, scope) => {
    const state = get()
    const target = resolveStoredPreviewItem(state, itemId, scope)
    if (!target) return
    if (state.activeItemId === target.id && isItemVisibleInScope(target, state.activeScopeKey))
      return
    previewLeaveGuards.request(activeWorkbenchGuardScope(state), () =>
      set((current) => ({
        activeItemId: target.id,
        activeItemIdByScope: {
          ...current.activeItemIdByScope,
          [current.activeScopeKey]: target.id
        },
        items: current.items.map((item) =>
          previewItemIdentityKey(item) === previewItemIdentityKey(target)
            ? { ...item, updatedAt: Date.now() }
            : item
        )
      }))
    )
  },

  // Removes one preview tab and repairs focus if the active tab disappeared.
  removeItem: (itemId, scope) => {
    if (!previewCloseGuards.request([itemId], () => get().removeItem(itemId, scope))) return false
    let removed = false
    const remove = (): boolean => {
      set((state) => {
        const target = resolveStoredPreviewItem(state, itemId, scope)
        if (!target) return state
        const visibleItemsBefore = state.items.filter((item) =>
          isItemVisibleInScope(item, state.activeScopeKey)
        )
        const removedVisibleIndex = visibleItemsBefore.findIndex(
          (item) => previewItemIdentityKey(item) === previewItemIdentityKey(target)
        )
        const removedIndex = state.items.findIndex(
          (item) => previewItemIdentityKey(item) === previewItemIdentityKey(target)
        )

        if (removedIndex === -1) return state
        removed = true

        const items = state.items.filter(
          (item) => previewItemIdentityKey(item) !== previewItemIdentityKey(target)
        )
        const visibleItems = items.filter((item) =>
          isItemVisibleInScope(item, state.activeScopeKey)
        )
        const activeItem = state.items.find(
          (item) =>
            item.id === state.activeItemId && isItemVisibleInScope(item, state.activeScopeKey)
        )
        const removesActiveItem =
          !!activeItem && previewItemIdentityKey(activeItem) === previewItemIdentityKey(target)
        const activeItemId = removesActiveItem
          ? (getRepairedActiveItemId(visibleItems, removedVisibleIndex) ?? visibleItems.at(-1)?.id)
          : state.activeItemId
        const activeItemIdByScope = { ...state.activeItemIdByScope }
        if (activeItemId) activeItemIdByScope[state.activeScopeKey] = activeItemId
        else delete activeItemIdByScope[state.activeScopeKey]

        return {
          items,
          activeItemId,
          activeItemIdByScope,
          // An empty workbench has nothing to show, so closing the last tab collapses it.
          panelState: visibleItems.length > 0 ? state.panelState : 'collapsed',
          panelStateByScope:
            visibleItems.length > 0
              ? state.panelStateByScope
              : { ...state.panelStateByScope, [state.activeScopeKey]: 'collapsed' },
          expandedToolItemId:
            state.expandedToolItemId === target.id ? null : state.expandedToolItemId,
          fileDialogItem: itemId === PROJECT_FILES_PREVIEW_ID ? undefined : state.fileDialogItem
        }
      })
      return removed
    }
    const target = resolveStoredPreviewItem(get(), itemId, scope)
    const state = get()
    const activeItem = state.items.find(
      (item) => item.id === state.activeItemId && isItemVisibleInScope(item, state.activeScopeKey)
    )
    return target &&
      activeItem &&
      previewItemIdentityKey(target) === previewItemIdentityKey(activeItem)
      ? previewLeaveGuards.request(activeWorkbenchGuardScope(get()), remove)
      : remove()
  },

  // Closes every preview tab except the kept one, which becomes the active tab. Owned here (not
  // composed from removeItem by callers) so expanded-surface and file-dialog teardown rules stay
  // in one place.
  removeOtherItems: (keepItemId, keepScope) => {
    const initial = get()
    const keepItem = resolveStoredPreviewItem(initial, keepItemId, keepScope)
    if (!keepItem) return false
    const visibleItems = initial.items.filter((item) =>
      isItemVisibleInScope(item, initial.activeScopeKey)
    )
    const removableItems = visibleItems.filter(
      (item) => previewItemIdentityKey(item) !== previewItemIdentityKey(keepItem)
    )
    if (
      !previewCloseGuards.request(
        removableItems.map((item) => item.id),
        () => get().removeOtherItems(keepItemId, keepScope)
      )
    )
      return false

    const workbenchScope =
      initial.activeItemId !== keepItem.id ? activeWorkbenchGuardScope(initial) : undefined
    const removesProjectFilesTab =
      keepItem.id !== PROJECT_FILES_PREVIEW_ID &&
      visibleItems.some((item) => item.id === PROJECT_FILES_PREVIEW_ID)
    const dialogScope =
      removesProjectFilesTab && initial.fileDialogItem
        ? dialogPreviewGuardScope(initial.fileDialogItem.projectId, initial.fileDialogItem.id)
        : undefined
    const remove = (): true => {
      set((state) => {
        const keepsProjectFilesTab = keepItem.id === PROJECT_FILES_PREVIEW_ID
        const closesProjectFilesTab =
          !keepsProjectFilesTab && state.items.some((item) => item.id === PROJECT_FILES_PREVIEW_ID)
        const removableKeys = new Set(removableItems.map((item) => previewItemIdentityKey(item)))
        const items = state.items.filter((item) => !removableKeys.has(previewItemIdentityKey(item)))

        return {
          items,
          activeItemId: keepItem.id,
          activeItemIdByScope: {
            ...state.activeItemIdByScope,
            [state.activeScopeKey]: keepItem.id
          },
          expandedToolItemId: items.some((item) => item.id === state.expandedToolItemId)
            ? state.expandedToolItemId
            : null,
          fileDialogItem: closesProjectFilesTab ? undefined : state.fileDialogItem
        }
      })
      return true
    }
    return previewLeaveGuards.request(dialogScope, () =>
      previewLeaveGuards.request(workbenchScope, remove)
    )
  },

  // Drops all preview tabs owned by a deleted session and keeps focus on a valid tab.
  removeSessionItems: (sessionId, skipGuard = false) => {
    const prune = (): void => {
      set((currentState) => {
        const nextCurrent = pruneSessionFromSlice(currentState, sessionId)
        let byProject = currentState.byProject
        for (const [projectId, slice] of Object.entries(currentState.byProject)) {
          const pruned = pruneSessionFromSlice(slice, sessionId)
          if (pruned === slice) continue
          if (byProject === currentState.byProject) byProject = { ...currentState.byProject }
          byProject[projectId] = pruned
        }
        const clearsDialog =
          !!currentState.fileDialogItem &&
          previewItemBelongsToSession(currentState.fileDialogItem, sessionId)
        const clearsExpandedTool =
          !!currentState.expandedToolItemId &&
          !nextCurrent.items.some((item) => item.id === currentState.expandedToolItemId)

        if (
          nextCurrent === currentState &&
          byProject === currentState.byProject &&
          !clearsDialog &&
          !clearsExpandedTool
        )
          return currentState

        return {
          ...(nextCurrent === currentState ? null : nextCurrent),
          ...(byProject === currentState.byProject ? null : { byProject }),
          ...(clearsDialog ? { fileDialogItem: undefined } : null),
          ...(clearsExpandedTool ? { expandedToolItemId: null } : null)
        }
      })
    }

    if (skipGuard) {
      prune()
      return
    }

    // A user-initiated Session deletion can still be canceled by a dirty preview. Lifecycle events
    // pass skipGuard after the Session is already gone, so cleanup cannot be left pending forever.
    const state = get()
    const activeItem = state.items.find(
      (item) => item.id === state.activeItemId && isItemVisibleInScope(item, state.activeScopeKey)
    )
    const workbenchScope =
      activeItem && previewItemBelongsToSession(activeItem, sessionId)
        ? activeWorkbenchGuardScope(state)
        : undefined
    const dialogScope =
      state.fileDialogItem && previewItemBelongsToSession(state.fileDialogItem, sessionId)
        ? dialogPreviewGuardScope(state.fileDialogItem.projectId, state.fileDialogItem.id)
        : undefined
    previewLeaveGuards.request(dialogScope, () => previewLeaveGuards.request(workbenchScope, prune))
  },

  // Expands a tool tab (files) into a large modal surface, or restores the inline panel layout.
  setToolItemExpanded: (itemId) => {
    set({ expandedToolItemId: itemId })
  },

  openFileDialog: (item, skipGuard = false) => {
    const current = get().fileDialogItem
    return previewLeaveGuards.request(
      skipGuard ? undefined : dialogPreviewGuardScope(current?.projectId, current?.id),
      () => set({ fileDialogItem: item })
    )
  },

  closeFileDialog: (skipGuard = false) => {
    const item = get().fileDialogItem
    return previewLeaveGuards.request(
      skipGuard ? undefined : dialogPreviewGuardScope(item?.projectId, item?.id),
      () => set({ fileDialogItem: undefined })
    )
  },

  // Records an explicit open request so the resizable panel can expand even if it is already open.
  openPanel: () => {
    // There is no empty workbench surface to reveal; the panel only exists for preview tabs.
    if (!get().items.some((item) => isItemVisibleInScope(item, get().activeScopeKey))) return

    set((state) => ({
      panelState: 'open',
      panelStateByScope: { ...state.panelStateByScope, [state.activeScopeKey]: 'open' },
      openRequestVersion: state.openRequestVersion + 1
    }))
  },

  // Stores the manual collapsed state without changing preview item data.
  collapsePanel: () => {
    previewLeaveGuards.request(activeWorkbenchGuardScope(get()), () =>
      set((state) => ({
        panelState: 'collapsed',
        panelStateByScope: { ...state.panelStateByScope, [state.activeScopeKey]: 'collapsed' }
      }))
    )
  },

  // Keeps the header toggle behavior centralized with the panel state.
  togglePanel: () => {
    if (get().panelState === 'collapsed') {
      get().openPanel()
      return
    }

    get().collapsePanel()
  },

  // Mirrors resize-library state into the store after drag or imperative panel changes.
  syncPanelState: (panelState) => {
    const sync = (): true => {
      set((state) => {
        const hasVisibleItem = state.items.some((item) =>
          isItemVisibleInScope(item, state.activeScopeKey)
        )
        const nextPanelState = panelState === 'open' && !hasVisibleItem ? 'collapsed' : panelState
        return {
          panelState: nextPanelState,
          panelStateByScope: {
            ...state.panelStateByScope,
            [state.activeScopeKey]: nextPanelState
          }
        }
      })
      return true
    }
    return panelState === 'collapsed'
      ? previewLeaveGuards.request(activeWorkbenchGuardScope(get()), sync)
      : sync()
  }
}))

export {
  createNotebookPreviewItem,
  createProjectFilesPreviewItem,
  createProjectLibraryPreviewItem,
  createProjectComputePreviewItem,
  createSessionPlanPreviewItem,
  createSessionSubagentsPreviewItem,
  createSessionReviewerPreviewItem
}

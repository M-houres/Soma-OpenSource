import { useEffect, useRef } from 'react'
import {
  getDesktopRuntimeEpoch,
  desktopRuntimeWritable,
  useDesktopRuntimeRecoveryStore
} from '../../stores/desktop-runtime-recovery-store'

import {
  PREVIEW_STATE_VERSION,
  MAX_PERSISTED_PREVIEW_ITEMS,
  createEmptyPersistedPreviewState,
  inferPersistedPreviewScope,
  normalizePersistedPreviewState,
  persistedPreviewScopeKey,
  type PersistedPreviewFileItem,
  type PersistedSubagentsPreviewItem,
  type PersistedPreviewState,
  type PreviewStateSnapshot,
  type SavePreviewStateResult,
  type SavePreviewStateRequest
} from '../../../../shared/preview-state'
import { parseLiteratureAttachmentVersionReference } from '../../../../shared/literature-attachment-reference'
import { getUploadedAttachmentPath } from '../../../../shared/uploads'
import {
  previewItemIdentityKey,
  previewScopeKey,
  usePreviewWorkbenchStore,
  type PreviewFileFormat,
  type PreviewFileSource,
  type RestoredPreviewSlice
} from '../../stores/preview-workbench-store'
import { useSessionStore, type ChatSession } from '../../stores/session-store'
import { getPreviewFormatForFile } from '../../pages/workspace/preview-support'

type PreviewStoreState = ReturnType<typeof usePreviewWorkbenchStore.getState>
type PreviewSave = (request: SavePreviewStateRequest) => Promise<SavePreviewStateResult>
type PreviewSaveInput = Omit<SavePreviewStateRequest, 'expectedRevision'>
type FinalizedUploadPreview = {
  managedFileId: string
  sessionId: string
  path: string
  size: number
  mimeType?: string
}
type ProjectUploadPreviewIndex = {
  sessions: Map<string, { session: ChatSession; uploadIds: Set<string> }>
  uploads: Map<string, FinalizedUploadPreview>
}
type PreviewSaveScheduler = {
  schedule: (request: PreviewSaveInput) => void
  beginRestore: (projectId: string) => void
  endRestore: (projectId: string) => void
  getGeneration: (projectId: string) => number
  acceptLoadedSnapshot: (
    projectId: string,
    generation: number,
    snapshot: PreviewStateSnapshot | null
  ) => boolean
  hasFailure: (projectId: string) => boolean
  waitForIdle: (projectId: string) => Promise<void>
  flush: () => Promise<void>
}

const reportPersistenceError = (error: unknown): void => {
  console.warn('Preview persistence failed', error)
}

const previewValuesEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => previewValuesEqual(value, right[index]))
    )
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false

  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord)
  return (
    leftKeys.length === Object.keys(rightRecord).length &&
    leftKeys.every(
      (key) =>
        Object.hasOwn(rightRecord, key) && previewValuesEqual(leftRecord[key], rightRecord[key])
    )
  )
}

// Session store updates replace changed Sessions. Keep a derived Project lookup so restores query
// only the persisted Upload ids and rescan Messages only when a Session object changes. Bound the
// recent-Project cache so removed or long-inactive Projects cannot retain Session message graphs for
// the renderer lifetime.
const MAX_UPLOAD_PREVIEW_INDEX_PROJECTS = 8
const uploadPreviewIndexes = new Map<string, ProjectUploadPreviewIndex>()

const getUploadPreviewIndex = (projectId: string): ProjectUploadPreviewIndex => {
  const cached = uploadPreviewIndexes.get(projectId)
  const index = cached ?? { sessions: new Map(), uploads: new Map() }

  // Map insertion order supplies a small LRU without another cache abstraction.
  if (cached) uploadPreviewIndexes.delete(projectId)
  uploadPreviewIndexes.set(projectId, index)
  while (uploadPreviewIndexes.size > MAX_UPLOAD_PREVIEW_INDEX_PROJECTS) {
    const oldestProjectId = uploadPreviewIndexes.keys().next().value
    if (oldestProjectId === undefined) break
    uploadPreviewIndexes.delete(oldestProjectId)
  }

  return index
}

const synchronizeUploadPreviewIndex = (
  sessions: ChatSession[]
): ReadonlyMap<string, FinalizedUploadPreview> => {
  const projectId = sessions[0]?.projectId
  if (!projectId) return new Map()

  const index = getUploadPreviewIndex(projectId)
  const currentSessionIds = new Set<string>()

  for (const session of sessions) {
    if (session.projectId !== projectId) continue
    currentSessionIds.add(session.id)
    const cached = index.sessions.get(session.id)
    if (cached?.session === session) continue

    for (const uploadId of cached?.uploadIds ?? []) index.uploads.delete(uploadId)

    const uploadIds = new Set<string>()
    for (const message of session.messages) {
      for (const upload of message.uploads ?? []) {
        const previewId = `upload:${upload.id}`
        uploadIds.add(previewId)
        index.uploads.set(previewId, {
          ...upload,
          managedFileId: upload.id,
          path: getUploadedAttachmentPath(upload, session.projectId)
        })
      }
    }
    index.sessions.set(session.id, { session, uploadIds })
  }

  for (const [sessionId, cached] of index.sessions) {
    if (currentSessionIds.has(sessionId)) continue
    for (const uploadId of cached.uploadIds) index.uploads.delete(uploadId)
    index.sessions.delete(sessionId)
  }

  return index.uploads
}

const indexAuthoritativeArtifactIds = (sessions: ChatSession[]): ReadonlyMap<string, string> => {
  const artifactIdByRecordId = new Map<string, string>()

  for (const session of sessions) {
    for (const artifact of session.artifacts ?? []) {
      if (artifact.kind === 'managed-file' && artifact.artifactId) {
        artifactIdByRecordId.set(artifact.id, artifact.artifactId)
      }
    }
  }

  return artifactIdByRecordId
}

const canonicalizeLiteraturePreviewState = (
  state: PersistedPreviewState
): PersistedPreviewState => {
  const withScope = <Item extends PersistedPreviewFileItem | PersistedSubagentsPreviewItem>(
    item: Item
  ): Item => (item.scope ? item : { ...item, scope: inferPersistedPreviewScope(item.sessionId) })
  const canonicalItems = state.items.map((item: PersistedPreviewFileItem) => {
    const normalized = withScope(item)
    if (normalized.source !== 'literature') return normalized
    const versionId = parseLiteratureAttachmentVersionReference(normalized.path)
    return versionId ? { ...normalized, id: `literature:${versionId}` } : normalized
  })
  const items = [
    ...new Map(
      canonicalItems.map((item) => [
        `${persistedPreviewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))}:${item.id}`,
        item
      ])
    ).values()
  ]
  const activeItem = state.items.find((item) => item.id === state.activeItemId)
  const activeVersionId =
    activeItem?.source === 'literature'
      ? parseLiteratureAttachmentVersionReference(activeItem.path)
      : undefined
  const canonicalIdByPreviousId = new Map(
    state.items.flatMap((item, index) =>
      canonicalItems[index]?.id && canonicalItems[index].id !== item.id
        ? [[item.id, canonicalItems[index].id] as const]
        : []
    )
  )
  const scopeState = state.scopeState
    ? Object.fromEntries(
        Object.entries(state.scopeState).map(([scopeKey, scope]) => [
          scopeKey,
          {
            ...scope,
            ...(scope.activeItemId && canonicalIdByPreviousId.has(scope.activeItemId)
              ? { activeItemId: canonicalIdByPreviousId.get(scope.activeItemId) }
              : {})
          }
        ])
      )
    : undefined

  return {
    ...state,
    activeItemId: activeVersionId ? `literature:${activeVersionId}` : state.activeItemId,
    ...(scopeState ? { scopeState } : {}),
    ...(state.subagents ? { subagents: withScope(state.subagents) } : {}),
    ...(state.subagentItems
      ? { subagentItems: state.subagentItems.map((item) => withScope(item)) }
      : {}),
    items
  }
}

// Applies only the changes made after `base` to the authoritative state. This preserves remote tabs
// while retaining local actions since the last accepted snapshot, including the rejected write.
const rebasePreviewState = (
  base: PersistedPreviewState,
  local: PersistedPreviewState,
  authoritative: PersistedPreviewState
): PersistedPreviewState => {
  base = canonicalizeLiteraturePreviewState(base)
  local = canonicalizeLiteraturePreviewState(local)
  authoritative = canonicalizeLiteraturePreviewState(authoritative)
  const itemKey = (item: PersistedPreviewFileItem): string =>
    `${persistedPreviewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))}:${item.id}`
  const baseItems = new Map(base.items.map((item) => [itemKey(item), item]))
  const localItems = new Map(local.items.map((item) => [itemKey(item), item]))
  const mergedItems = authoritative.items
    .filter((item) => !(baseItems.has(itemKey(item)) && !localItems.has(itemKey(item))))
    .map((item) => {
      const localItem = localItems.get(itemKey(item))
      const baseItem = baseItems.get(itemKey(item))
      return localItem && (!baseItem || !previewValuesEqual(localItem, baseItem)) ? localItem : item
    })
  const mergedIds = new Set(mergedItems.map((item) => itemKey(item)))

  for (const localItem of local.items) {
    const key = itemKey(localItem)
    const baseItem = baseItems.get(key)
    if (!mergedIds.has(key) && (!baseItem || !previewValuesEqual(localItem, baseItem))) {
      mergedItems.push(localItem)
    }
  }

  // Scope selections conflict independently. Merge each scope against the same base so a remote
  // change in one Session is not discarded just because another Session changed locally.
  const mergeChangedRecord = <Value>(
    baseRecord: Readonly<Record<string, Value>> | undefined,
    localRecord: Readonly<Record<string, Value>> | undefined,
    authoritativeRecord: Readonly<Record<string, Value>> | undefined
  ): Record<string, Value> | undefined => {
    const baseValues = baseRecord ?? {}
    const localValues = localRecord ?? {}
    const authoritativeValues = authoritativeRecord ?? {}
    const keys = new Set([
      ...Object.keys(baseValues),
      ...Object.keys(localValues),
      ...Object.keys(authoritativeValues)
    ])
    const merged: Record<string, Value> = {}
    for (const key of keys) {
      const baseValue = baseValues[key]
      const localValue = localValues[key]
      const authoritativeValue = authoritativeValues[key]
      if (!previewValuesEqual(localValue, baseValue)) {
        if (localValue !== undefined) merged[key] = localValue
      } else if (authoritativeValue !== undefined) {
        merged[key] = authoritativeValue
      }
    }
    return Object.keys(merged).length > 0 ? merged : undefined
  }

  const subagentItemsOf = (
    state: PersistedPreviewState
  ): PersistedSubagentsPreviewItem[] | undefined =>
    state.subagentItems ?? (state.subagents ? [state.subagents] : undefined)
  const subagentItemsByKey = (
    items: PersistedSubagentsPreviewItem[] | undefined
  ): Record<string, PersistedSubagentsPreviewItem> =>
    Object.fromEntries(
      (items ?? []).map((item) => [
        `${persistedPreviewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))}:${item.id}`,
        item
      ])
    )
  const mergedSubagentItems = Object.values(
    mergeChangedRecord(
      subagentItemsByKey(subagentItemsOf(base)),
      subagentItemsByKey(subagentItemsOf(local)),
      subagentItemsByKey(subagentItemsOf(authoritative))
    ) ?? {}
  )
  return normalizePersistedPreviewState({
    ...authoritative,
    panelState: local.panelState !== base.panelState ? local.panelState : authoritative.panelState,
    activeItemId:
      local.activeItemId !== base.activeItemId ? local.activeItemId : authoritative.activeItemId,
    activeScopeKey:
      local.activeScopeKey !== base.activeScopeKey
        ? local.activeScopeKey
        : authoritative.activeScopeKey,
    scopeState: mergeChangedRecord(base.scopeState, local.scopeState, authoritative.scopeState),
    items: mergedItems,
    subagents: mergedSubagentItems[0],
    subagentItems: mergedSubagentItems
  })
}

// Serializes saves per Project while coalescing queued snapshots to the newest state. Different
// Projects drain independently, and a failed write does not prevent a newer snapshot from being saved.
const createPreviewSaveScheduler = (
  save: PreviewSave,
  reportError: (error: unknown) => void,
  restoreConflict: (projectId: string, snapshot: PreviewStateSnapshot | null) => void
): PreviewSaveScheduler => {
  const queues = new Map<
    string,
    {
      epoch: number
      pendingState: PersistedPreviewState | undefined
      pendingBaseState: PersistedPreviewState | undefined
      inFlightState: PersistedPreviewState | undefined
      drain: Promise<void> | undefined
    }
  >()
  const failures = new Map<
    string,
    {
      state: PersistedPreviewState
      error: unknown
    }
  >()
  const revisions = new Map<string, number>()
  const generations = new Map<string, number>()
  const acceptedStates = new Map<string, PersistedPreviewState>()
  // A Project's first snapshot load races the navigation effects that activate an empty Project
  // slice. Defer write-through while that load is in flight so the empty slice cannot overwrite the
  // saved tabs before they are restored. The newest deferred state is merged and written afterwards.
  const activeRestores = new Map<string, number>()
  const deferredStates = new Map<string, PersistedPreviewState>()
  // A renderer that starts directly inside a Workspace can emit scope-sync writes before the first
  // snapshot load begins. Those blank slices predate hydration and must never reach the backend.
  const hydratedProjects = new Set<string>()

  const bumpGeneration = (projectId: string): void => {
    generations.set(projectId, (generations.get(projectId) ?? 0) + 1)
  }

  // Retire queued work immediately; a completed old write may have reached the backend, but its
  // response must not seed revisions or trigger conflict retries in the new attachment.
  useDesktopRuntimeRecoveryStore.subscribe((state, previous) => {
    if (state.epoch === previous.epoch && state.phase === previous.phase) return
    if (state.phase === 'connected' && state.epoch === previous.epoch) return
    for (const [projectId, queue] of queues) {
      queue.pendingState = undefined
      queue.pendingBaseState = undefined
      bumpGeneration(projectId)
    }
    failures.clear()
    revisions.clear()
    acceptedStates.clear()
    deferredStates.clear()
    hydratedProjects.clear()
  })

  const schedule = ({ projectId, state }: PreviewSaveInput): void => {
    if (!desktopRuntimeWritable()) return
    state = canonicalizeLiteraturePreviewState(state)
    // Only the empty placeholder written by scope synchronization must wait for the snapshot load.
    // A real tab opened during the load is a user change and is written immediately; the stale load
    // is rejected and retried instead of losing that tab.
    const hasDurableItems =
      state.items.length > 0 ||
      (state.subagentItems?.length ?? 0) > 0 ||
      state.subagents !== undefined
    if (
      ((activeRestores.get(projectId) ?? 0) > 0 || !hydratedProjects.has(projectId)) &&
      !hasDurableItems
    ) {
      deferredStates.set(projectId, state)
      return
    }
    const queue = queues.get(projectId) ?? {
      epoch: getDesktopRuntimeEpoch(),
      pendingState: undefined,
      pendingBaseState: undefined,
      inFlightState: undefined,
      drain: undefined
    }
    if (queue.pendingState && previewValuesEqual(queue.pendingState, state)) return
    if (
      !queue.pendingState &&
      queue.inFlightState &&
      previewValuesEqual(queue.inFlightState, state)
    ) {
      return
    }
    if (!queue.drain && previewValuesEqual(acceptedStates.get(projectId), state)) return

    queue.pendingState = state
    queue.pendingBaseState = undefined
    queues.set(projectId, queue)
    bumpGeneration(projectId)

    if (queue.drain) return

    const drain = (async () => {
      try {
        while (queue.pendingState) {
          if (queue.epoch !== getDesktopRuntimeEpoch() || !desktopRuntimeWritable()) {
            queue.pendingState = undefined
            break
          }
          const nextState = queue.pendingState
          const nextBaseState =
            queue.pendingBaseState ??
            acceptedStates.get(projectId) ??
            createEmptyPersistedPreviewState()
          queue.pendingState = undefined
          queue.pendingBaseState = undefined
          queue.inFlightState = nextState

          try {
            const result = await save({
              projectId,
              state: nextState,
              expectedRevision: revisions.get(projectId) ?? 0
            })
            if (queue.epoch !== getDesktopRuntimeEpoch() || !desktopRuntimeWritable()) return
            if (result.status === 'conflict') {
              const authoritativeState = canonicalizeLiteraturePreviewState(
                result.snapshot?.state ?? createEmptyPersistedPreviewState()
              )
              const localState = queue.pendingState ?? nextState
              const localBaseState = nextBaseState
              const revision = result.snapshot?.revision ?? 0
              revisions.set(projectId, revision)
              acceptedStates.set(projectId, authoritativeState)
              bumpGeneration(projectId)
              failures.delete(projectId)

              if (localState && localBaseState) {
                const rebasedState = rebasePreviewState(
                  localBaseState,
                  localState,
                  authoritativeState
                )
                restoreConflict(projectId, { state: rebasedState, revision })
                if (!previewValuesEqual(rebasedState, authoritativeState)) {
                  queue.pendingState = rebasedState
                  queue.pendingBaseState = authoritativeState
                  continue
                }
              } else {
                restoreConflict(projectId, result.snapshot)
              }

              queue.pendingState = undefined
              queue.pendingBaseState = undefined
              break
            }
            revisions.set(projectId, Math.max(revisions.get(projectId) ?? 0, result.revision))
            acceptedStates.set(projectId, nextState)
            bumpGeneration(projectId)
            failures.delete(projectId)
          } catch (error) {
            if (queue.epoch !== getDesktopRuntimeEpoch() || !desktopRuntimeWritable()) return
            failures.set(projectId, { state: nextState, error })
            bumpGeneration(projectId)
            reportError(error)
          } finally {
            queue.inFlightState = undefined
          }
        }
      } finally {
        if (queues.get(projectId) === queue) queues.delete(projectId)
      }
    })()
    queue.drain = drain
    void drain.catch(() => undefined)
  }

  const flush = async (): Promise<void> => {
    for (const [projectId, state] of deferredStates) {
      if ((activeRestores.get(projectId) ?? 0) === 0) {
        deferredStates.delete(projectId)
        schedule({ projectId, state })
      }
    }
    for (const [projectId, failure] of failures) {
      if (!queues.has(projectId)) schedule({ projectId, state: failure.state })
    }

    while (queues.size > 0) {
      await Promise.all(
        [...queues.values()]
          .map((queue) => queue.drain)
          .filter((drain): drain is Promise<void> => !!drain)
      )
    }

    if (failures.size > 0) {
      throw failures.values().next().value?.error ?? new Error('Preview persistence flush failed')
    }
  }

  const getGeneration = (projectId: string): number => generations.get(projectId) ?? 0

  const beginRestore = (projectId: string): void => {
    activeRestores.set(projectId, (activeRestores.get(projectId) ?? 0) + 1)
  }

  const endRestore = (projectId: string): void => {
    const remaining = (activeRestores.get(projectId) ?? 0) - 1
    if (remaining > 0) {
      activeRestores.set(projectId, remaining)
      return
    }
    activeRestores.delete(projectId)
    const deferred = deferredStates.get(projectId)
    if (deferred) {
      deferredStates.delete(projectId)
      // An empty deferred state is the blank slice produced while the Project was activating. The
      // restored snapshot supersedes it; writing it back would erase the tabs we just restored.
      const hasDurableItems =
        deferred.items.length > 0 ||
        (deferred.subagentItems?.length ?? 0) > 0 ||
        deferred.subagents !== undefined
      if (hasDurableItems) schedule({ projectId, state: deferred })
    }
  }

  const hasFailure = (projectId: string): boolean => failures.has(projectId)

  const waitForIdle = async (projectId: string): Promise<void> => {
    let drain = queues.get(projectId)?.drain
    while (drain) {
      await drain
      drain = queues.get(projectId)?.drain
    }
  }

  const acceptLoadedSnapshot = (
    projectId: string,
    generation: number,
    snapshot: PreviewStateSnapshot | null
  ): boolean => {
    if (
      generation !== getGeneration(projectId) ||
      queues.has(projectId) ||
      failures.has(projectId)
    ) {
      return false
    }

    revisions.set(projectId, Math.max(revisions.get(projectId) ?? 0, snapshot?.revision ?? 0))
    acceptedStates.set(
      projectId,
      canonicalizeLiteraturePreviewState(snapshot?.state ?? createEmptyPersistedPreviewState())
    )
    hydratedProjects.add(projectId)
    return true
  }

  return {
    schedule,
    beginRestore,
    endRestore,
    getGeneration,
    acceptLoadedSnapshot,
    hasFailure,
    waitForIdle,
    flush
  }
}

// Projects the live store slice down to its durable subset: file previews plus the one Session-scoped
// Subagents selection. Other tool tabs and external source URLs remain runtime-only.
const toPersistedPreviewState = (state: PreviewStoreState): PersistedPreviewState => {
  const fileItems = state.items.filter((item) => item.type === 'file')
  const retainedKeys = new Set(
    [...fileItems]
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .slice(0, MAX_PERSISTED_PREVIEW_ITEMS)
      .map((item) => previewItemIdentityKey(item))
  )
  const retainedFileItems = fileItems.filter((item) =>
    retainedKeys.has(previewItemIdentityKey(item))
  )
  const subagentItems: PersistedSubagentsPreviewItem[] = state.items
    .filter(
      (candidate): candidate is Extract<PreviewStoreState['items'][number], { type: 'tool' }> =>
        candidate.type === 'tool' &&
        candidate.toolKind === 'subagents' &&
        Boolean(candidate.selectedAgentFrameId)
    )
    .map((candidate) => ({
      id: candidate.id,
      sessionId: candidate.sessionId,
      scope: candidate.scope,
      title: candidate.title,
      type: 'tool' as const,
      toolKind: 'subagents' as const,
      selectedAgentFrameId: candidate.selectedAgentFrameId!
    }))
  const subagents = subagentItems[0]
  const retainedItems = [...retainedFileItems, ...subagentItems]
  const scopeKeyForItem = (item: (typeof retainedItems)[number]): string =>
    previewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))
  const activeItemInScope = retainedItems.find(
    (item) =>
      item.id === state.activeItemId &&
      (item.scope?.kind === 'project' || scopeKeyForItem(item) === state.activeScopeKey)
  )
  // The same file id can legitimately exist in two Sessions. An unscoped fallback is only safe
  // when exactly one tab carries the id; otherwise it would persist another Session's active tab.
  const sameIdItems = state.activeItemId
    ? retainedItems.filter((item) => item.id === state.activeItemId)
    : []
  const sessionSelectionSettled = Boolean(useSessionStore.getState().selectedSessionId)
  const activeItem =
    activeItemInScope ??
    (!sessionSelectionSettled && sameIdItems.length === 1 ? sameIdItems[0] : undefined)
  const persistedActiveScopeKey =
    activeItem && activeItem.scope?.kind !== 'project'
      ? scopeKeyForItem(activeItem)
      : state.activeScopeKey
  const activeItemId = activeItem?.id

  const activeItemIdByScope = { ...state.activeItemIdByScope }
  if (activeItemId) activeItemIdByScope[persistedActiveScopeKey] = activeItemId
  const panelStateByScope = {
    ...state.panelStateByScope,
    [persistedActiveScopeKey]: state.panelState
  }
  const scopeKeys = new Set([
    ...Object.keys(activeItemIdByScope),
    ...Object.keys(panelStateByScope)
  ])
  const scopeState = Object.fromEntries(
    [...scopeKeys].flatMap((scopeKey) => {
      const requestedActiveItemId = activeItemIdByScope[scopeKey]
      const activeItem = requestedActiveItemId
        ? retainedItems.find(
            (item) =>
              item.id === requestedActiveItemId &&
              (item.scope?.kind === 'project' || scopeKeyForItem(item) === scopeKey)
          )
        : undefined
      const panelState = panelStateByScope[scopeKey]
      return activeItem || panelState
        ? [
            [
              scopeKey,
              {
                ...(activeItem ? { activeItemId: activeItem.id } : {}),
                ...(panelState ? { panelState } : {})
              }
            ] as const
          ]
        : []
    })
  )

  return {
    version: PREVIEW_STATE_VERSION,
    panelState: state.panelState,
    activeItemId,
    activeScopeKey: persistedActiveScopeKey,
    ...(Object.keys(scopeState).length > 0 ? { scopeState } : {}),
    ...(subagents ? { subagents } : {}),
    ...(subagentItems.length > 0 ? { subagentItems } : {}),
    items: retainedFileItems.map((item) => ({
      id: item.id,
      sessionId: item.sessionId,
      ...(item.scope ? { scope: item.scope } : {}),
      title: item.title,
      source: item.source,
      path: item.path,
      format: item.format,
      name: item.name,
      ...(item.mimeType ? { mimeType: item.mimeType } : {}),
      ...(item.size !== undefined ? { size: item.size } : {}),
      ...(item.mtimeMs !== undefined ? { mtimeMs: item.mtimeMs } : {}),
      ...(item.artifactId ? { artifactId: item.artifactId } : {}),
      ...(item.managedFileId ? { managedFileId: item.managedFileId } : {}),
      ...(item.selectedVersionId ? { selectedVersionId: item.selectedVersionId } : {}),
      ...(item.versionNumber !== undefined ? { versionNumber: item.versionNumber } : {}),
      ...(item.originSession ? { originSession: item.originSession } : {})
    }))
  }
}

// Rebuilds the store's restore payload and repairs upload paths that changed after staging.
const toRestoredSlice = (
  persisted: PersistedPreviewState,
  sessions: ChatSession[] = [],
  restorableSessionIds?: ReadonlySet<string>
): RestoredPreviewSlice => {
  // Hydrated sessions hold finalized upload paths while persisted tabs may still reference staging.
  const uploadByPreviewId = synchronizeUploadPreviewIndex(sessions)
  const artifactIdByRecordId = indexAuthoritativeArtifactIds(sessions)
  const scopeIsRestorable = (scope: ReturnType<typeof inferPersistedPreviewScope>): boolean =>
    scope.kind !== 'session' || !restorableSessionIds || restorableSessionIds.has(scope.sessionId)
  const restoredItems = persisted.items.flatMap((item) => {
    const scope = item.scope ?? inferPersistedPreviewScope(item.sessionId)
    if (!scopeIsRestorable(scope)) return []
    const upload = item.source === 'upload' ? uploadByPreviewId.get(item.id) : undefined
    // Restore managed identity only from authoritative data for the persisted source.
    const hasArtifactSource = item.source === undefined || item.source === 'artifact'
    const artifactId = hasArtifactSource
      ? (item.artifactId ?? artifactIdByRecordId.get(item.id))
      : undefined
    const hydratedManagedFileId =
      item.source === 'upload' ? upload?.managedFileId : hasArtifactSource ? artifactId : undefined
    const managedFileId = item.managedFileId ?? hydratedManagedFileId
    const mimeType = upload?.mimeType ?? item.mimeType
    const currentFormat = getPreviewFormatForFile({ name: item.name, mimeType })

    return [
      {
        id: item.id,
        sessionId: upload?.sessionId ?? item.sessionId,
        scope,
        title: item.title,
        type: 'file' as const,
        source: item.source as PreviewFileSource | undefined,
        path: upload?.path ?? item.path,
        // Re-evaluate the format from current name/MIME metadata, falling back to the stored result.
        format: currentFormat === 'unknown' ? (item.format as PreviewFileFormat) : currentFormat,
        name: item.name,
        ...(mimeType ? { mimeType } : {}),
        ...(upload?.size !== undefined || item.size !== undefined
          ? { size: upload?.size ?? item.size }
          : {}),
        ...(item.mtimeMs !== undefined ? { mtimeMs: item.mtimeMs } : {}),
        ...(artifactId ? { artifactId } : {}),
        ...(managedFileId ? { managedFileId } : {}),
        ...(item.selectedVersionId ? { selectedVersionId: item.selectedVersionId } : {}),
        ...(item.versionNumber !== undefined ? { versionNumber: item.versionNumber } : {}),
        ...(item.originSession ? { originSession: item.originSession } : {})
      }
    ]
  })
  const canonicalizedItems = restoredItems.map((item) => {
    if (item.source !== 'literature') return item
    const versionId = parseLiteratureAttachmentVersionReference(item.path)
    return versionId ? { ...item, id: `literature:${versionId}` } : item
  })
  const uniqueItems = [
    ...new Map(
      canonicalizedItems.map((item) => [`${persistedPreviewScopeKey(item.scope)}:${item.id}`, item])
    ).values()
  ]
  const canonicalIdByPreviousId = new Map(
    restoredItems.flatMap((item, index) =>
      canonicalizedItems[index]?.id && canonicalizedItems[index].id !== item.id
        ? [[item.id, canonicalizedItems[index].id] as const]
        : []
    )
  )
  const canonicalActiveItemId = persisted.activeItemId
    ? (canonicalIdByPreviousId.get(persisted.activeItemId) ?? persisted.activeItemId)
    : undefined
  const activeItem = persisted.items.find((item) => item.id === persisted.activeItemId)
  const activeVersionId =
    activeItem?.source === 'literature'
      ? parseLiteratureAttachmentVersionReference(activeItem.path)
      : undefined
  const requestedActiveItemId = activeVersionId
    ? `literature:${activeVersionId}`
    : canonicalActiveItemId

  const subagentItems = (
    persisted.subagentItems ?? (persisted.subagents ? [persisted.subagents] : [])
  )
    .filter((item) => scopeIsRestorable(item.scope ?? inferPersistedPreviewScope(item.sessionId)))
    .map((item) => ({
      ...item,
      scope: item.scope ?? inferPersistedPreviewScope(item.sessionId),
      type: 'tool' as const,
      toolKind: 'subagents' as const
    }))
  const allItems = [...uniqueItems, ...subagentItems]
  const itemScopeKey = (item: (typeof allItems)[number]): string =>
    persistedPreviewScopeKey(item.scope ?? inferPersistedPreviewScope(item.sessionId))
  const isVisibleInScope = (item: (typeof allItems)[number], scopeKey: string): boolean =>
    item.scope?.kind === 'project' || itemScopeKey(item) === scopeKey
  const scopeKeyIsRestorable = (scopeKey: string): boolean => {
    if (scopeKey === 'project' || scopeKey === 'draft') return true
    if (!scopeKey.startsWith('session:') || !restorableSessionIds) return true
    return restorableSessionIds.has(scopeKey.slice('session:'.length))
  }
  const requestedActiveScopeKey =
    persisted.activeScopeKey && scopeKeyIsRestorable(persisted.activeScopeKey)
      ? persisted.activeScopeKey
      : undefined
  const activeRestoredItem = requestedActiveItemId
    ? allItems.find(
        (item) =>
          item.id === requestedActiveItemId &&
          (!requestedActiveScopeKey || isVisibleInScope(item, requestedActiveScopeKey))
      )
    : undefined
  const activeScopeKey =
    requestedActiveScopeKey ??
    (activeRestoredItem
      ? itemScopeKey(activeRestoredItem)
      : persistedPreviewScopeKey({ kind: 'draft' }))
  const activeItemId = activeRestoredItem?.id
  const activeItemIdByScope: Record<string, string | undefined> = {}
  const panelStateByScope: Record<string, 'open' | 'collapsed'> = {}

  for (const [scopeKey, scopeState] of Object.entries(persisted.scopeState ?? {})) {
    if (!scopeKeyIsRestorable(scopeKey)) continue
    const canonicalScopeActiveItemId = scopeState.activeItemId
      ? (canonicalIdByPreviousId.get(scopeState.activeItemId) ?? scopeState.activeItemId)
      : undefined
    const scopeActiveItem = canonicalScopeActiveItemId
      ? allItems.find(
          (item) => item.id === canonicalScopeActiveItemId && isVisibleInScope(item, scopeKey)
        )
      : undefined
    if (scopeActiveItem) activeItemIdByScope[scopeKey] = scopeActiveItem.id
    if (scopeState.panelState) panelStateByScope[scopeKey] = scopeState.panelState
  }
  if (activeItemId) activeItemIdByScope[activeScopeKey] = activeItemId
  panelStateByScope[activeScopeKey] ??= persisted.panelState

  return {
    panelState: persisted.panelState,
    activeItemId,
    activeScopeKey,
    activeItemIdByScope,
    panelStateByScope,
    items: allItems
  }
}

const suppressedConflictRestoreSaves = new Set<string>()

const applyPreviewRestore = (projectId: string, apply: () => boolean): boolean => {
  suppressedConflictRestoreSaves.add(projectId)
  try {
    return apply()
  } finally {
    suppressedConflictRestoreSaves.delete(projectId)
  }
}

const restorePreviewConflict = (projectId: string, snapshot: PreviewStateSnapshot | null): void => {
  const store = usePreviewWorkbenchStore.getState()
  // The next activation will merge a fresh durable snapshot into the cached runtime-owned tabs.
  if (store.activeProjectId !== projectId) return

  const projectSessions = useSessionStore
    .getState()
    .sessions.filter((session) => session.projectId === projectId)
  const restorableSessionIds = new Set(
    projectSessions
      .filter((session) => session.archivedAt === undefined)
      .map((session) => session.id)
  )
  store.activateProject(
    projectId,
    snapshot
      ? toRestoredSlice(snapshot.state, projectSessions, restorableSessionIds)
      : { items: [] },
    false,
    (apply) => applyPreviewRestore(projectId, apply)
  )
}

// WorkspacePage can unmount while an IPC save is still in flight. Keep one renderer-lifetime scheduler
// so a later Workspace mount cannot start a competing queue for the same Project.
const previewSaveScheduler = createPreviewSaveScheduler(
  (request) => window.api.preview.save(request),
  reportPersistenceError,
  restorePreviewConflict
)
const schedulePreviewSave = previewSaveScheduler.schedule
const flushPreviewPersistence = previewSaveScheduler.flush

// Persists and restores the preview panel per project: saves the outgoing project before switching,
// loads the incoming project's saved slice, and flushes the current project on unmount (e.g. Home).
export const usePreviewPersistence = (
  activeProjectId: string | undefined,
  isSessionPersistenceReady: boolean
): void => {
  const previousProjectIdRef = useRef<string | undefined>(undefined)
  const recoveryEpoch = useDesktopRuntimeRecoveryStore((state) => state.epoch)
  const recoveryPhase = useDesktopRuntimeRecoveryStore((state) => state.phase)

  useEffect(() => {
    // Upload preview paths can only be reconciled after persisted sessions have hydrated.
    if (!isSessionPersistenceReady || !['connected', 'reconciling'].includes(recoveryPhase)) return

    const previousProjectId = previousProjectIdRef.current
    const store = usePreviewWorkbenchStore.getState()

    // Persist the outgoing project, but only when the store's live top-level slice actually belongs to it
    // (store.activeProjectId === previousProjectId). If a prior switch's async load never applied — it
    // rejected, or was superseded by a rapid re-switch before activateProject ran — the top-level slice
    // still belongs to a different project, and saving it under previousProjectId would overwrite that
    // project's persisted tabs with another's. Skipping is safe: nothing new was shown for
    // previousProjectId in that case, so its last saved state stands.
    if (
      previousProjectId &&
      previousProjectId !== activeProjectId &&
      store.activeProjectId === previousProjectId
    ) {
      schedulePreviewSave({ projectId: previousProjectId, state: toPersistedPreviewState(store) })
    }

    previousProjectIdRef.current = activeProjectId

    if (!activeProjectId) return

    let cancelled = false
    const loadLatest = async (): Promise<void> => {
      const loadGeneration = previewSaveScheduler.getGeneration(activeProjectId)
      previewSaveScheduler.beginRestore(activeProjectId)
      try {
        const snapshot = await window.api.preview.load({ projectId: activeProjectId })
        if (cancelled || recoveryEpoch !== getDesktopRuntimeEpoch()) return

        if (!previewSaveScheduler.acceptLoadedSnapshot(activeProjectId, loadGeneration, snapshot)) {
          const currentStore = usePreviewWorkbenchStore.getState()
          if (currentStore.activeProjectId === activeProjectId) return
          if (previewSaveScheduler.hasFailure(activeProjectId)) {
            currentStore.activateProject(activeProjectId)
            return
          }

          await previewSaveScheduler.waitForIdle(activeProjectId)
          if (!cancelled) await loadLatest()
          return
        }

        const projectSessions = useSessionStore
          .getState()
          .sessions.filter((session) => session.projectId === activeProjectId)
        const restorableSessionIds = new Set(
          projectSessions
            .filter((session) => session.archivedAt === undefined)
            .map((session) => session.id)
        )
        usePreviewWorkbenchStore
          .getState()
          .activateProject(
            activeProjectId,
            snapshot
              ? toRestoredSlice(snapshot.state, projectSessions, restorableSessionIds)
              : undefined,
            false,
            (apply) => !cancelled && applyPreviewRestore(activeProjectId, apply)
          )
      } finally {
        previewSaveScheduler.endRestore(activeProjectId)
      }
    }

    void loadLatest().catch(reportPersistenceError)

    return () => {
      cancelled = true
    }
  }, [activeProjectId, isSessionPersistenceReady, recoveryEpoch, recoveryPhase])

  // Write through workbench changes so a process-level restart cannot lose the selected Subagent
  // Frame (or another durable preview change) before React gets an unmount opportunity.
  useEffect(() => {
    const unsubscribe = usePreviewWorkbenchStore.subscribe((state) => {
      if (!state.activeProjectId) return
      if (suppressedConflictRestoreSaves.has(state.activeProjectId)) return
      schedulePreviewSave({
        projectId: state.activeProjectId,
        state: toPersistedPreviewState(state)
      })
    })

    return () => {
      unsubscribe()
      const state = usePreviewWorkbenchStore.getState()
      if (state.activeProjectId) {
        schedulePreviewSave({
          projectId: state.activeProjectId,
          state: toPersistedPreviewState(state)
        })
      }
      state.closeFileDialog()
    }
  }, [])
}

export { flushPreviewPersistence, toPersistedPreviewState, toRestoredSlice }

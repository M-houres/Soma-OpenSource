import { z } from 'zod'
import { sanitizeAnnotations } from '../../../../shared/annotations'
import type { ResearchSourceReference } from '../../../../shared/session-message-contract'
import { MAX_RESEARCH_SOURCE_CONTEXT_LENGTH } from '../../../../shared/session-persistence'
import { sanitizeSessionGoal } from '../../../../shared/session-goal'
import type { ComposerDraft } from './composer-contract'
import { docToText } from './composer/composer-doc'

const STORAGE_KEY = 'open-science-composer-drafts-v1'
const RECOVERY_STORAGE_KEY = 'open-science-composer-drafts-recovery-v1'
const storedResearchSourceSchema = z.object({
  type: z.literal('source'),
  sourceKind: z.enum(['database', 'connector', 'workflow']),
  sourceId: z.string().min(1).max(512),
  name: z.string().min(1).max(512),
  context: z.string().min(1).max(MAX_RESEARCH_SOURCE_CONTEXT_LENGTH),
  skillId: z.string().min(1).max(512).optional()
})
const storedDraftNodeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  storedResearchSourceSchema
])
type StoredDraftNode = z.infer<typeof storedDraftNodeSchema>
const storedDraftSchema = z.object({
  projectId: z.string(),
  key: z.string(),
  text: z.string(),
  goal: z.unknown().optional(),
  docNodes: z.array(storedDraftNodeSchema).optional(),
  annotations: z.array(z.unknown()),
  files: z.array(
    z.object({ name: z.string(), size: z.number().nonnegative(), receipt: z.string().optional() })
  ),
  automaticReadingEnabled: z.boolean()
})
type StoredDraft = z.infer<typeof storedDraftSchema>
const envelopeSchema = z.object({
  version: z.literal(1),
  scope: z.string(),
  drafts: z.array(storedDraftSchema),
  updatedAt: z.number().nonnegative().optional()
})
type StoredEnvelope = z.infer<typeof envelopeSchema>
let enabled = false
let storage = (): Storage => sessionStorage
let scope: string | undefined
let drafts: StoredDraft[] = []
let failed = false
let durableWriteChain: Promise<void> = Promise.resolve()
let durableWriteFailed = false
const writers = new Set<() => void>()
const draftObservers = new Set<(projectId: string, key: string, draft: ComposerDraft) => void>()
const persistedDraftObservers = new Set<
  (projectId: string, key: string, draft: ComposerDraft) => void
>()
const draftChangeObservers = new Set<() => void>()
export const observeComposerDrafts = (
  observer: (projectId: string, key: string, draft: ComposerDraft) => void
): (() => void) => {
  draftObservers.add(observer)
  return () => {
    draftObservers.delete(observer)
  }
}
export const observeComposerDraftChanges = (observer: () => void): (() => void) => {
  draftChangeObservers.add(observer)
  return () => {
    draftChangeObservers.delete(observer)
  }
}
// Unlike `observeComposerDrafts`, this fires only after the serialized envelope was written to the
// active storage. Recovery handoffs use it so a navigation intent is not treated as complete while it
// still exists only in renderer memory.
export const observePersistedComposerDrafts = (
  observer: (projectId: string, key: string, draft: ComposerDraft) => void
): (() => void) => {
  persistedDraftObservers.add(observer)
  return () => {
    persistedDraftObservers.delete(observer)
  }
}
const notifyDraftChanges = (): void => {
  for (const observer of draftChangeObservers) observer()
}
export const notifyComposerDraftChanges = notifyDraftChanges
const deletedProjects = new Set<string>()
const deletedSessions = new Set<string>()

const mirrorDraftEnvelope = (serializedEnvelope: string): void => {
  const saveToMain = typeof window === 'undefined' ? undefined : window.api?.composerDrafts?.save
  if (!saveToMain) return
  durableWriteChain = durableWriteChain.then(
    async () => {
      try {
        await saveToMain(serializedEnvelope)
        durableWriteFailed = false
      } catch {
        // Keep the localStorage copy authoritative and allow the next save to retry.
        durableWriteFailed = true
      }
    },
    () => undefined
  )
}

const save = (): boolean => {
  if (!enabled) return false
  if (!scope) {
    failed = true
    return false
  }
  try {
    const serialized = JSON.stringify({
      version: 1,
      scope,
      updatedAt: Date.now(),
      drafts
    } satisfies StoredEnvelope)
    storage().setItem(STORAGE_KEY, serialized)
    mirrorDraftEnvelope(serialized)
    failed = false
    return true
  } catch {
    failed = true
    // A failed overwrite must not leave an older, possibly already-sent draft available to reload.
    // Keep the current in-memory drafts for the explicit copy fallback.
    try {
      storage().removeItem(STORAGE_KEY)
    } catch {
      /* Storage access itself may be denied. */
    }
    return false
  }
}

// Web drafts stay tab-local with a server-supplied authorization scope. Desktop has one main
// renderer per profile: its Chromium localStorage survives a process restart and is isolated by
// the profile's userData/sessionData directory, independently of the backend's ephemeral port.
export const configureComposerDraftStorage = (
  nextScope?: string,
  lifetime: 'tab' | 'profile' = 'tab'
): void => {
  enabled = true
  storage = lifetime === 'profile' ? () => localStorage : () => sessionStorage
  scope = nextScope
  drafts = []
  deletedProjects.clear()
  deletedSessions.clear()
  durableWriteChain = Promise.resolve()
  durableWriteFailed = false
  failed = !scope
  try {
    const raw = storage().getItem(STORAGE_KEY)
    const parsed = raw ? envelopeSchema.safeParse(JSON.parse(raw)) : undefined
    const recoveryRaw = storage().getItem(RECOVERY_STORAGE_KEY)
    const recovery = recoveryRaw ? envelopeSchema.safeParse(JSON.parse(recoveryRaw)) : undefined
    if (scope && recovery?.success && recovery.data.scope === scope) {
      drafts = recovery.data.drafts
      storage().setItem(STORAGE_KEY, JSON.stringify(recovery.data))
      storage().removeItem(RECOVERY_STORAGE_KEY)
    } else if (scope && parsed?.success && parsed.data.scope === scope) {
      drafts = parsed.data.drafts
    } else {
      storage().removeItem(STORAGE_KEY)
      storage().removeItem(RECOVERY_STORAGE_KEY)
    }
  } catch {
    failed = true
  }
}

// localStorage is synchronous and keeps normal restarts fast, but Chromium does not promise that a
// DOMStorage mutation reaches disk before the whole process is killed. The main-process copy is
// published atomically before a forced-exit recovery. Merge by updatedAt so a newer local copy (for
// example after a transient IPC failure) is never discarded by an older durable copy.
export const restoreComposerDraftStorage = async (): Promise<void> => {
  const loadFromMain = typeof window === 'undefined' ? undefined : window.api?.composerDrafts?.load
  if (!enabled || !scope || !loadFromMain) return
  try {
    const mainRaw = await loadFromMain()
    const main = mainRaw ? envelopeSchema.safeParse(JSON.parse(mainRaw)) : undefined
    const localRaw = storage().getItem(STORAGE_KEY)
    const local = localRaw ? envelopeSchema.safeParse(JSON.parse(localRaw)) : undefined
    const localEnvelope = local?.success ? local.data : undefined
    const mainEnvelope = main?.success ? main.data : undefined
    const localMatches = localEnvelope?.scope === scope
    const mainMatches = mainEnvelope?.scope === scope
    if (!mainMatches && !localMatches) return

    const localUpdatedAt = localMatches ? (localEnvelope?.updatedAt ?? 0) : -1
    const mainUpdatedAt = mainMatches ? (mainEnvelope?.updatedAt ?? 0) : -1
    if (mainEnvelope && mainMatches && (!localMatches || mainUpdatedAt > localUpdatedAt)) {
      drafts = mainEnvelope.drafts
      storage().setItem(STORAGE_KEY, mainRaw!)
      failed = false
    } else if (localEnvelope && localMatches && localRaw) {
      drafts = localEnvelope.drafts
      failed = false
      if (localUpdatedAt > mainUpdatedAt || !mainMatches) mirrorDraftEnvelope(localRaw)
    }
    notifyDraftChanges()
  } catch {
    // Recovery is additive. A local profile copy remains authoritative if the durable copy cannot be
    // read, and the next edit repairs the main-process file.
  }
}

export const revokeComposerDraftStorage = (): void => {
  failed = false
  enabled = false
  scope = undefined
  drafts = []
  durableWriteChain = Promise.resolve()
  durableWriteFailed = false
  try {
    storage().removeItem(STORAGE_KEY)
    storage().removeItem(RECOVERY_STORAGE_KEY)
  } catch {
    /* Re-pairing changes scope even if removal fails. */
  }
}

export const preserveComposerDraftsForRecovery = (): void => {
  for (const writer of writers) writer()
  if (!scope) return
  try {
    const raw = storage().getItem(STORAGE_KEY)
    const parsed = raw ? envelopeSchema.safeParse(JSON.parse(raw)) : undefined
    if (parsed?.success && parsed.data.scope === scope) {
      storage().setItem(RECOVERY_STORAGE_KEY, JSON.stringify(parsed.data))
    }
  } catch {
    // Recovery is best-effort; the in-memory draft remains available to the dialog copy action.
  }
}

export const readComposerDraft = (
  projectId: string,
  key: string,
  retryMessage: string
): ComposerDraft | undefined => {
  const saved = drafts.find((draft) => draft.projectId === projectId && draft.key === key)
  if (!saved) return undefined
  const restoredNodes = saved.docNodes?.length
    ? saved.docNodes.map((node) =>
        node.type === 'source' ? ({ ...node } satisfies ResearchSourceReference) : node
      )
    : saved.text
      ? [{ type: 'text' as const, text: saved.text }]
      : []
  return {
    doc: { nodes: restoredNodes },
    goal: sanitizeSessionGoal(saved.goal),
    annotations: sanitizeAnnotations(saved.annotations),
    attachments: [],
    attachmentTransfers: saved.files.map((file) => ({
      transferId: `recovered-${crypto.randomUUID()}`,
      name: file.name,
      totalBytes: file.size,
      receivedBytes: 0,
      status: 'error',
      error: retryMessage,
      recoveryReceipt: file.receipt
    })),
    automaticReadingEnabled: saved.automaticReadingEnabled
  }
}

// Project overviews render before Workspace mounts its composer, so they cannot rely on the live
// draftsRef alone. This reads the same profile-scoped snapshot that the composer restores from and
// only reports the project-owned new-conversation slot.
export const readComposerDraftProjectIds = (): ReadonlySet<string> => {
  const projectIds = new Set<string>()
  for (const draft of drafts) {
    if (
      draft.key !== `new:${draft.projectId}` ||
      (!draft.text.trim() &&
        !draft.goal &&
        draft.annotations.length === 0 &&
        draft.files.length === 0)
    ) {
      continue
    }
    projectIds.add(draft.projectId)
  }
  return projectIds
}

export const writeComposerDraft = (projectId: string, key: string, draft: ComposerDraft): void => {
  for (const observer of draftObservers) observer(projectId, key, draft)
  if (!enabled || deletedProjects.has(projectId) || deletedSessions.has(key)) {
    notifyDraftChanges()
    return
  }
  // Files, Skills, Artifact and Session chips are restored as editable labels; a restored draft
  // never silently reattaches their stale context or queue intents. Research source references are
  // different: they are the explicit database/Connector choice for this draft, so persist their
  // compact structured form to keep the hidden prompt context intact across restarts.
  const docNodes: StoredDraftNode[] = []
  for (const node of draft.doc.nodes) {
    if (node.type === 'source') {
      docNodes.push({ ...node })
      continue
    }
    const text = node.type === 'pasted-text' ? node.text : docToText({ nodes: [node] })
    if (!text) continue
    const previous = docNodes.at(-1)
    if (previous?.type === 'text') previous.text += text
    else docNodes.push({ type: 'text', text })
  }
  const text = docNodes
    .map((node) => (node.type === 'source' ? docToText({ nodes: [node] }) : node.text))
    .join('')
  const pastedIds = new Set(
    draft.doc.nodes.flatMap((node) =>
      node.type === 'pasted-text' && node.attachmentId ? [node.attachmentId] : []
    )
  )
  const files = [
    ...draft.attachments
      .filter((file) => !pastedIds.has(file.id))
      .map((file) => ({
        name: file.originalName || file.name,
        size: file.size,
        receipt: file.draftReceipt
      })),
    ...draft.attachmentTransfers
      .filter((file) => !file.pastedTextId)
      .map((file) => ({ name: file.name, size: file.totalBytes, receipt: file.recoveryReceipt }))
  ]
  const goal = sanitizeSessionGoal(draft.goal)
  drafts = drafts.filter((saved) => saved.projectId !== projectId || saved.key !== key)
  if (text || goal || draft.annotations.length || files.length)
    drafts.push({
      projectId,
      key,
      text,
      ...(goal ? { goal } : {}),
      ...(docNodes.length ? { docNodes } : {}),
      annotations: draft.annotations,
      files,
      automaticReadingEnabled: draft.automaticReadingEnabled
    })
  if (save()) {
    for (const observer of persistedDraftObservers) observer(projectId, key, draft)
  }
  // Notify after the serialized snapshot is replaced so overview hooks can read the new state.
  notifyDraftChanges()
}

export const removeComposerDrafts = (projectId: string, key?: string): void => {
  if (key) deletedSessions.add(key)
  else deletedProjects.add(projectId)
  drafts = drafts.filter(
    (draft) => draft.projectId !== projectId || (key !== undefined && draft.key !== key)
  )
  save()
  notifyDraftChanges()
}

export const composerDraftStorageFailed = (): boolean => failed

export const registerComposerDraftWriter = (writer: () => void): (() => void) => {
  writers.add(writer)
  return () => {
    writers.delete(writer)
  }
}

export const flushComposerDrafts = (): { failed: boolean; text: string; count: number } => {
  for (const writer of writers) writer()
  return {
    failed,
    count: drafts.length,
    text: drafts
      .map((draft) =>
        [
          draft.projectId,
          draft.key,
          draft.text,
          ...sanitizeAnnotations(draft.annotations).map((annotation) => JSON.stringify(annotation)),
          ...draft.files.map((file) => file.name)
        ].join('\n')
      )
      .join('\n\n')
  }
}

export const flushComposerDraftDurability = async (): Promise<boolean> => {
  for (const writer of writers) writer()
  let observed: Promise<void>
  do {
    observed = durableWriteChain
    await observed
  } while (observed !== durableWriteChain)
  return !failed && !durableWriteFailed
}

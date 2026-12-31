import type { PdfAnnotation, PdfAnnotationSource } from '../../../shared/pdf-annotations'
import { create } from 'zustand'

import { recordLastOpenedProject } from '@/lib/last-opened-project'
import type { CustomizeGoal } from '@/lib/customize-chat'
import type { ComposerDoc } from '@/pages/workspace/composer/composer-doc'

import { useProjectStore } from './project-store'
import {
  dialogPreviewGuardScope,
  previewLeaveGuards,
  workbenchPreviewGuardScope
} from './preview-leave-guard'
import {
  activePreviewScope,
  createPendingPdfContext,
  draftPreviewScope,
  previewScopeKey,
  usePreviewWorkbenchStore,
  type PreviewFileItem
} from './preview-workbench-store'
import {
  findMostRecentSessionId as findMostRecentProjectSessionId,
  useSessionStore
} from './session-store'
import type { ProjectFileItem } from '../../../shared/project-files'
import {
  MAX_SESSION_PDF_CONTEXTS,
  type LiteratureScopeReference,
  type SessionPdfContextSource
} from '../../../shared/session-persistence'

export type NavigationView = 'home' | 'library' | 'workspace'
export type NavigationOrigin = 'user' | 'notification' | 'automatic'

// Workspace owns the mutable composer draft. It projects only the capability Global Search needs,
// avoiding a second draft model or cross-Project mention handoff.
export type ArtifactMentionAvailability = {
  projectId: string
  canMention: boolean
}

export type CustomizePrefillIntent = {
  projectId: string
  goal: CustomizeGoal
  requestId: number
}

export type LiteratureReviewPrefillIntent = {
  projectId: string
  scope: LiteratureScopeReference
  prompt: string
  requestId: number
}

export type PdfReadingDocument = Readonly<{
  item: PreviewFileItem
  source: SessionPdfContextSource
}>

export type WslSupportPrefillIntent = {
  projectId: string
  doc: ComposerDoc
  setupSessionToken: string
  requestId: number
}

// A Soma research draft is staged exactly once into a native New Conversation. It is intentionally
// a draft handoff rather than an automatic send: the user reviews the staged question and resources
// in the native composer before any runtime call can happen.
export type SomaResearchPrefillIntent = {
  projectId?: string
  doc: ComposerDoc
  requestId: number
}

const somaResearchPrefillConsumers = new Set<(intent: SomaResearchPrefillIntent) => void>()

export const observeSomaResearchPrefillConsumed = (
  observer: (intent: SomaResearchPrefillIntent) => void
): (() => void) => {
  somaResearchPrefillConsumers.add(observer)
  return () => {
    somaResearchPrefillConsumers.delete(observer)
  }
}

type NavigationStore = {
  view: NavigationView
  activeProjectId: string | undefined
  // A global New research composer can be edited before any Project exists. It is not persisted in
  // navigation storage; the draft itself is persisted by the native composer under the sentinel
  // scope above. The first send atomically creates or reuses the default Project and clears this flag.
  isSomaGlobalResearchDraft: boolean
  // Advances only for explicit user navigation. Deferred startup intents observe this instead of
  // treating lifecycle/deep-link redirects as user choices.
  userNavigationRevision: number
  // Advances when an explicit navigation intent should supersede a deferred startup deep link.
  // Desktop-notification clicks count here, but not as in-app user navigation above.
  explicitNavigationRevision: number
  // Project id targeted by a pending `Chat with agent` prefill, consumed once by WorkspacePage when it
  // opens that project's New Conversation draft. Undefined means no prefill is pending.
  pendingCustomizePrefill: CustomizePrefillIntent | undefined
  // A Library entry can open a normal New Conversation with its visible retrieval scope already
  // staged. Workspace consumes this once; the user can still edit or discard the draft.
  pendingLiteratureReviewPrefill: LiteratureReviewPrefillIntent | undefined
  pendingWslSupportPrefill: WslSupportPrefillIntent | undefined
  pendingSomaResearchPrefill: SomaResearchPrefillIntent | undefined
  // Home consumes this one-shot intent to open its existing New Project dialog.
  pendingProjectCreation: boolean
  pendingWslSetupAfterProjectCreation: boolean
  // A same-Project Artifact selected from global search. WorkspacePage consumes it once and appends
  // its immutable Version reference to the currently active composer draft.
  pendingArtifactMention: ProjectFileItem | undefined
  // One user-level Literature Item selected outside Workspace Preview. Library consumes this once
  // and opens its detail without encoding transient UI selection into a route or persisted state.
  pendingLiteratureItemId: string | undefined
  pendingLiteratureAnnotation: PdfAnnotation | undefined
  pendingLiteraturePdfImport: PdfAnnotationSource | undefined
  // One explicit user-level Literature section selected outside the Library. Library consumes this
  // once after routing so a user-level open can land on All references instead of the Inbox.
  pendingLiteratureLibrarySection: 'library' | 'inbox' | undefined
  // One explicit Project scope selected outside the Library. Library consumes this once instead of
  // inferring scope from the retained activeProjectId, which also survives user-level Library opens.
  pendingLiteratureProjectId: string | undefined
  // One explicit Collection scope selected outside the Library. Library consumes this once after
  // routing so sent Collection mentions can reopen their matching view.
  pendingLiteratureCollectionId: string | undefined
  // The active Workspace composer publishes whether it can currently accept one more Artifact.
  artifactMentionAvailability: ArtifactMentionAvailability | undefined
  recordUserNavigation: () => void
  goHome: (origin: NavigationOrigin) => void
  returnFromLibrary: (origin: NavigationOrigin) => void
  openLibrary: (origin: NavigationOrigin, options?: { section?: 'library' | 'inbox' }) => void
  openLiteratureItem: (
    itemId: string,
    origin: NavigationOrigin,
    annotation?: PdfAnnotation,
    afterNavigate?: () => void
  ) => void
  openProjectLiterature: (
    projectId: string,
    origin: NavigationOrigin,
    options?: { pdf: PdfAnnotationSource }
  ) => boolean
  openCollectionLiterature: (collectionId: string, origin: NavigationOrigin) => boolean
  openProject: (projectId: string, origin: NavigationOrigin, afterNavigate?: () => void) => boolean
  // Opens the project's existing New Conversation draft without selecting a persisted Session.
  openProjectDraft: (
    projectId: string,
    origin: NavigationOrigin,
    afterNavigate?: () => void
  ) => boolean
  // Opens the native research composer without creating a Project or selecting the most recent one.
  openGlobalResearchDraft: (origin: NavigationOrigin) => boolean
  // Binds the already-open global research draft to the Project resolved by its first send.
  adoptGlobalResearchDraftProject: (projectId: string) => boolean
  openSession: (
    projectId: string,
    sessionId: string,
    origin: NavigationOrigin,
    afterNavigate?: () => void
  ) => boolean
  // Opens a session knowing only its id (e.g. a desktop-notification click); a no-op when the
  // session no longer exists or hasn't loaded yet.
  openSessionById: (
    sessionId: string,
    origin: NavigationOrigin,
    afterNavigate?: () => void
  ) => boolean
  // Leaves a Workspace whose Project disappeared from the authoritative Project list. This recovery
  // bypasses preview leave guards because the missing Project is no longer a valid editing scope.
  discardInvalidProject: (projectId: string) => void
  // Opens a project's New Conversation draft (no Specialist binding) carrying a `/customize` prefill.
  // The intent does not send, create a session, or imply mutation approval; WorkspacePage consumes the
  // prefill once and clears it.
  startCustomizeConversation: (projectId: string, goal?: CustomizeGoal) => void
  startLiteratureReviewConversation: (
    projectId: string,
    scope: LiteratureScopeReference,
    prompt: string
  ) => boolean
  // Opens a project's New Conversation draft with one immutable Library PDF staged as Reading.
  // The Session and durable PDF binding are still created only when the user sends the first turn.
  startPdfReadingConversation: (
    projectId: string,
    item: PreviewFileItem,
    source: SessionPdfContextSource
  ) => boolean
  startPdfReadingConversations: (
    projectId: string,
    documents: readonly PdfReadingDocument[]
  ) => boolean
  consumeCustomizePrefill: (expectedRequestId?: number) => void
  consumeLiteratureReviewPrefill: (expectedRequestId?: number) => void
  startWslSupportConversation: (
    projectId: string,
    doc: ComposerDoc,
    setupSessionToken: string
  ) => boolean
  consumeWslSupportPrefill: (expectedRequestId?: number) => void
  startSomaResearchDraft: (
    projectId: string,
    doc: ComposerDoc,
    origin?: NavigationOrigin
  ) => boolean
  startGlobalSomaResearchDraft: (doc: ComposerDoc, origin?: NavigationOrigin) => boolean
  consumeSomaResearchPrefill: (expectedRequestId?: number) => void
  requestProjectCreation: () => void
  requestWslSetupProjectCreation: () => void
  consumeProjectCreation: () => void
  consumeWslSetupProjectCreation: () => void
  requestArtifactMention: (file: ProjectFileItem) => void
  consumeArtifactMention: () => ProjectFileItem | undefined
  consumeLiteratureItem: (expectedItemId?: string) => string | undefined
  consumeLiteratureLibrarySection: () => 'library' | 'inbox' | undefined
  consumeLiteratureProject: (expectedProjectId?: string) => string | undefined
  consumeLiteratureCollection: (expectedCollectionId?: string) => string | undefined
  consumeLiteraturePdfImport: (source: PdfAnnotationSource) => PdfAnnotationSource | undefined
  setArtifactMentionAvailability: (availability: ArtifactMentionAvailability | undefined) => void
}

const navigationState = (
  state: NavigationStore,
  origin: NavigationOrigin,
  next: Pick<NavigationStore, 'view'> & Partial<Pick<NavigationStore, 'activeProjectId'>>
): Pick<
  NavigationStore,
  | 'view'
  | 'activeProjectId'
  | 'isSomaGlobalResearchDraft'
  | 'userNavigationRevision'
  | 'explicitNavigationRevision'
  | 'pendingLiteraturePdfImport'
  | 'pendingCustomizePrefill'
  | 'pendingLiteratureReviewPrefill'
  | 'pendingWslSupportPrefill'
  | 'pendingSomaResearchPrefill'
> => ({
  view: next.view,
  isSomaGlobalResearchDraft: false,
  pendingLiteraturePdfImport: undefined,
  pendingCustomizePrefill: undefined,
  pendingLiteratureReviewPrefill: undefined,
  pendingWslSupportPrefill: undefined,
  pendingSomaResearchPrefill: undefined,
  activeProjectId:
    next.view === 'home' ? undefined : (next.activeProjectId ?? state.activeProjectId),
  userNavigationRevision:
    origin === 'user' ? state.userNavigationRevision + 1 : state.userNavigationRevision,
  explicitNavigationRevision:
    origin === 'automatic' ? state.explicitNavigationRevision : state.explicitNavigationRevision + 1
})

// Picks the most recently updated non-pending session in a project so opening a project lands on its
// latest conversation instead of a blank workspace.
const findMostRecentSessionId = (projectId: string): string | undefined =>
  findMostRecentProjectSessionId(useSessionStore.getState().sessions, projectId)

const isActiveProject = (projectId: string): boolean =>
  useProjectStore
    .getState()
    .projects.some((project) => project.id === projectId && project.archivedAt === undefined)

const isActiveSession = (projectId: string, sessionId: string): boolean =>
  isActiveProject(projectId) &&
  useSessionStore
    .getState()
    .sessions.some(
      (session) =>
        session.id === sessionId &&
        session.projectId === projectId &&
        session.archivedAt === undefined
    )

const requestPreviewLeaveForCurrentWorkbench = (action: () => void): boolean => {
  const preview = usePreviewWorkbenchStore.getState()
  const dialogScope = dialogPreviewGuardScope(
    preview.fileDialogItem?.projectId,
    preview.fileDialogItem?.id
  )
  const workbenchScope = workbenchPreviewGuardScope(
    preview.activeProjectId,
    preview.activeItemId,
    preview.activeScopeKey
  )
  return previewLeaveGuards.request(dialogScope, () =>
    previewLeaveGuards.request(workbenchScope, action)
  )
}

const syncPreviewScopeToSelection = (): void => {
  const selectedSessionId = useSessionStore.getState().selectedSessionId
  usePreviewWorkbenchStore
    .getState()
    .syncActiveScope(previewScopeKey(activePreviewScope(selectedSessionId)))
}

// A same-Project Session switch replaces the visible preview scope just as surely as leaving the
// Project does. `sessionId: null` explicitly targets the New Conversation draft.
const requestPreviewLeaveForNavigation = (
  target: { view: NavigationView; projectId?: string; sessionId?: string | null },
  action: () => void
): boolean => {
  const navigation = useNavigationStore.getState()
  if (navigation.view !== 'workspace') {
    action()
    return true
  }

  const leavesCurrentWorkspace =
    target.view !== 'workspace' || target.projectId !== navigation.activeProjectId
  const currentSessionId = useSessionStore.getState().selectedSessionId
  const changesSession =
    !leavesCurrentWorkspace &&
    target.sessionId !== undefined &&
    (target.sessionId ?? undefined) !== currentSessionId

  if (!leavesCurrentWorkspace && !changesSession) {
    action()
    return true
  }

  return requestPreviewLeaveForCurrentWorkbench(action)
}

// Owns which top-level screen is visible and which project the workspace is scoped to. Session
// selection stays in the session store; this store coordinates it when navigating.
export const useNavigationStore = create<NavigationStore>((set, get) => ({
  view: 'home',
  activeProjectId: undefined,
  isSomaGlobalResearchDraft: false,
  userNavigationRevision: 0,
  explicitNavigationRevision: 0,
  pendingCustomizePrefill: undefined,
  pendingLiteratureReviewPrefill: undefined,
  pendingWslSupportPrefill: undefined,
  pendingSomaResearchPrefill: undefined,
  pendingProjectCreation: false,
  pendingWslSetupAfterProjectCreation: false,
  pendingArtifactMention: undefined,
  pendingLiteratureItemId: undefined,
  pendingLiteratureAnnotation: undefined,
  pendingLiteraturePdfImport: undefined,
  pendingLiteratureLibrarySection: undefined,
  pendingLiteratureProjectId: undefined,
  pendingLiteratureCollectionId: undefined,
  artifactMentionAvailability: undefined,

  // Records user-owned navigation that changes another store (for example, opening the local New
  // Conversation draft clears Session selection without changing the top-level view).
  recordUserNavigation: () =>
    set((state) => ({
      userNavigationRevision: state.userNavigationRevision + 1,
      explicitNavigationRevision: state.explicitNavigationRevision + 1,
      pendingLiteraturePdfImport: undefined,
      pendingCustomizePrefill: undefined,
      pendingLiteratureReviewPrefill: undefined,
      pendingWslSupportPrefill: undefined,
      pendingSomaResearchPrefill: undefined
    })),

  // Returns to the home screen without discarding session state.
  goHome: (origin) => {
    requestPreviewLeaveForNavigation({ view: 'home' }, () => {
      const current = get()
      // A user leaving a Project for Home has still just been working in that Project. Persist it
      // before Home clears activeProjectId so resource actions do not fall back to an older one.
      if (
        origin === 'user' &&
        current.view === 'workspace' &&
        current.activeProjectId &&
        isActiveProject(current.activeProjectId)
      ) {
        recordLastOpenedProject(current.activeProjectId)
      }
      set((state) => navigationState(state, origin, { view: 'home' }))
    })
  },

  // Library retains the Workspace selection, including an unsent New Conversation. Opening the
  // Project again would instead select its latest Session and replace that context.
  returnFromLibrary: (origin) => {
    const { view, activeProjectId } = get()
    if (view !== 'library') return
    if (!activeProjectId || !isActiveProject(activeProjectId)) {
      get().goHome(origin)
      return
    }

    const { selectedSessionId, clearSelection } = useSessionStore.getState()
    if (selectedSessionId && !isActiveSession(activeProjectId, selectedSessionId)) clearSelection()
    set((state) => navigationState(state, origin, { view: 'workspace', activeProjectId }))
    usePreviewWorkbenchStore.getState().activateProject(activeProjectId, undefined, true)
    syncPreviewScopeToSelection()
  },

  openLibrary: (origin, options) =>
    requestPreviewLeaveForNavigation({ view: 'library' }, () =>
      set((state) => ({
        ...navigationState(state, origin, { view: 'library' }),
        pendingLiteratureLibrarySection: options?.section ?? 'library',
        pendingLiteratureProjectId: undefined,
        pendingLiteratureCollectionId: undefined
      }))
    ),

  openLiteratureItem: (itemId, origin, annotation, afterNavigate) =>
    requestPreviewLeaveForNavigation({ view: 'library' }, () => {
      set((state) => ({
        ...navigationState(state, origin, { view: 'library' }),
        pendingLiteratureItemId: itemId,
        pendingLiteratureAnnotation: annotation,
        pendingLiteratureLibrarySection: undefined,
        pendingLiteratureProjectId: undefined,
        pendingLiteratureCollectionId: undefined
      }))
      afterNavigate?.()
    }),

  openProjectLiterature: (projectId, origin, options) => {
    if (!isActiveProject(projectId) || (options && options.pdf.projectId !== projectId))
      return false
    return requestPreviewLeaveForNavigation({ view: 'library' }, () =>
      set((state) => ({
        ...navigationState(state, origin, {
          view: 'library',
          activeProjectId: projectId
        }),
        pendingLiteratureLibrarySection: undefined,
        pendingLiteratureProjectId: projectId,
        pendingLiteratureCollectionId: undefined,
        pendingLiteraturePdfImport: options?.pdf
      }))
    )
  },

  openCollectionLiterature: (collectionId, origin) =>
    requestPreviewLeaveForNavigation({ view: 'library' }, () =>
      set((state) => ({
        ...navigationState(state, origin, { view: 'library' }),
        pendingLiteratureLibrarySection: undefined,
        pendingLiteratureProjectId: undefined,
        pendingLiteratureCollectionId: collectionId
      }))
    ),

  // Enters a project's workspace, selecting its most recent session when one exists. An explicit user
  // open also records the durable last-opened project so `Chat with agent` re-opens it next time.
  openProject: (projectId, origin, afterNavigate) => {
    if (!isActiveProject(projectId)) return false
    const mostRecentSessionId = findMostRecentSessionId(projectId)
    return requestPreviewLeaveForNavigation(
      { view: 'workspace', projectId, sessionId: mostRecentSessionId ?? null },
      () => {
        if (!isActiveProject(projectId)) return false

        if (mostRecentSessionId) {
          useSessionStore.getState().selectSession(mostRecentSessionId)
        } else {
          useSessionStore.getState().clearSelection()
        }

        if (origin === 'user') recordLastOpenedProject(projectId)

        set((state) =>
          navigationState(state, origin, { view: 'workspace', activeProjectId: projectId })
        )
        usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
        syncPreviewScopeToSelection()
        afterNavigate?.()
        return true
      }
    )
  },

  openProjectDraft: (projectId, origin, afterNavigate) => {
    if (!isActiveProject(projectId)) return false
    return requestPreviewLeaveForNavigation(
      { view: 'workspace', projectId, sessionId: null },
      () => {
        if (!isActiveProject(projectId)) return false
        useSessionStore.getState().clearSelection()

        if (origin === 'user') recordLastOpenedProject(projectId)

        set((state) =>
          navigationState(state, origin, { view: 'workspace', activeProjectId: projectId })
        )
        usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
        syncPreviewScopeToSelection()
        afterNavigate?.()
        return true
      }
    )
  },

  openGlobalResearchDraft: (origin) => {
    return requestPreviewLeaveForNavigation({ view: 'workspace' }, () => {
      useSessionStore.getState().clearSelection()
      set((state) => ({
        view: 'workspace',
        activeProjectId: undefined,
        isSomaGlobalResearchDraft: true,
        pendingLiteraturePdfImport: undefined,
        pendingCustomizePrefill: undefined,
        pendingLiteratureReviewPrefill: undefined,
        pendingWslSupportPrefill: undefined,
        pendingSomaResearchPrefill: undefined,
        userNavigationRevision:
          origin === 'user' ? state.userNavigationRevision + 1 : state.userNavigationRevision,
        explicitNavigationRevision:
          origin === 'automatic'
            ? state.explicitNavigationRevision
            : state.explicitNavigationRevision + 1
      }))
      usePreviewWorkbenchStore.getState().syncActiveScope(previewScopeKey(draftPreviewScope()))
      return true
    })
  },

  adoptGlobalResearchDraftProject: (projectId) => {
    if (!isActiveProject(projectId) || !get().isSomaGlobalResearchDraft) return false
    recordLastOpenedProject(projectId)
    set((state) =>
      navigationState(state, 'automatic', {
        view: 'workspace',
        activeProjectId: projectId
      })
    )
    usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
    return true
  },

  // Opens a specific session inside its project's workspace. An optional continuation runs only
  // after navigation, including when a dirty-preview confirmation deferred it.
  openSession: (projectId, sessionId, origin, afterNavigate) => {
    if (!isActiveSession(projectId, sessionId)) return false
    return requestPreviewLeaveForNavigation({ view: 'workspace', projectId, sessionId }, () => {
      if (!isActiveSession(projectId, sessionId)) return false
      useSessionStore.getState().selectSession(sessionId)

      if (origin === 'user') recordLastOpenedProject(projectId)

      set((state) =>
        navigationState(state, origin, { view: 'workspace', activeProjectId: projectId })
      )
      usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
      syncPreviewScopeToSelection()
      afterNavigate?.()
      return true
    })
  },

  // Resolves the session's project from the session store, then navigates exactly like
  // openSession. Unknown ids stay put: a notification for a deleted conversation must not
  // yank the user to a blank workspace.
  openSessionById: (sessionId, origin, afterNavigate) => {
    const session = useSessionStore
      .getState()
      .sessions.find((candidate) => candidate.id === sessionId)

    if (!session) return false
    return get().openSession(session.projectId, session.id, origin, afterNavigate)
  },

  discardInvalidProject: (projectId) => {
    const navigation = get()
    if (navigation.view !== 'workspace' || navigation.activeProjectId !== projectId) return

    useSessionStore.getState().clearSelection()
    set({ view: 'home', activeProjectId: undefined })
  },

  // Opens a project's New Conversation draft carrying a `/customize` prefill. Clears session selection
  // so the fresh draft has no Specialist binding, records the target as the last-opened project, and
  // stamps a pending prefill intent that WorkspacePage consumes once. The intent never sends or creates
  // a session; it is a navigation/prefill intent only.
  startCustomizeConversation: (projectId, goal = 'specialist') => {
    if (!isActiveProject(projectId)) return
    requestPreviewLeaveForNavigation({ view: 'workspace', projectId, sessionId: null }, () => {
      useSessionStore.getState().clearSelection()
      recordLastOpenedProject(projectId)

      set((state) => {
        const navigation = navigationState(state, 'user', {
          view: 'workspace',
          activeProjectId: projectId
        })
        return {
          ...navigation,
          pendingCustomizePrefill: {
            projectId,
            goal,
            requestId: navigation.explicitNavigationRevision
          }
        }
      })
      usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
      syncPreviewScopeToSelection()
    })
  },

  startLiteratureReviewConversation: (projectId, scope, prompt) => {
    if (!isActiveProject(projectId)) return false
    return requestPreviewLeaveForNavigation(
      { view: 'workspace', projectId, sessionId: null },
      () => {
        useSessionStore.getState().clearSelection()
        recordLastOpenedProject(projectId)
        set((state) => {
          const navigation = navigationState(state, 'user', {
            view: 'workspace',
            activeProjectId: projectId
          })
          return {
            ...navigation,
            pendingLiteratureReviewPrefill: {
              projectId,
              scope,
              prompt,
              requestId: navigation.explicitNavigationRevision
            }
          }
        })
        usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
        syncPreviewScopeToSelection()
        return true
      }
    )
  },

  startPdfReadingConversation: (projectId, item, source) => {
    return get().startPdfReadingConversations(projectId, [{ item, source }])
  },

  startPdfReadingConversations: (projectId, documents) => {
    const unique = [
      ...new Map(
        documents.map((document) => [
          `${document.source.sourceKind}:${document.source.sourceVersionId}`,
          document
        ])
      ).values()
    ]
    if (
      !isActiveProject(projectId) ||
      unique.length === 0 ||
      unique.length > MAX_SESSION_PDF_CONTEXTS
    )
      return false
    return requestPreviewLeaveForNavigation(
      { view: 'workspace', projectId, sessionId: null },
      () => {
        useSessionStore.getState().clearSelection()
        recordLastOpenedProject(projectId)
        set((state) =>
          navigationState(state, 'user', { view: 'workspace', activeProjectId: projectId })
        )

        const preview = usePreviewWorkbenchStore.getState()
        preview.activateProject(projectId, undefined, true)
        syncPreviewScopeToSelection()
        const scope = draftPreviewScope()
        for (const { item } of unique) preview.upsertItem({ ...item, projectId, scope }, true)
        preview.activateItem(unique[0].item.id, scope)
        preview.openPanel()
        preview.setPendingPdfContext(
          projectId,
          createPendingPdfContext(
            unique.map(({ item, source }) => ({
              kind: 'version',
              ...source,
              previewItemId: item.id
            }))
          )
        )
        return true
      }
    )
  },

  // Clears the consumed prefill intent so a later normal open starts fresh.
  consumeCustomizePrefill: (expectedRequestId) =>
    set((state) =>
      expectedRequestId === undefined ||
      state.pendingCustomizePrefill?.requestId === expectedRequestId
        ? { pendingCustomizePrefill: undefined }
        : {}
    ),

  consumeLiteratureReviewPrefill: (expectedRequestId) =>
    set((state) =>
      expectedRequestId === undefined ||
      state.pendingLiteratureReviewPrefill?.requestId === expectedRequestId
        ? { pendingLiteratureReviewPrefill: undefined }
        : {}
    ),

  startWslSupportConversation: (projectId, doc, setupSessionToken) => {
    if (!isActiveProject(projectId)) return false
    return requestPreviewLeaveForNavigation(
      { view: 'workspace', projectId, sessionId: null },
      () => {
        useSessionStore.getState().clearSelection()
        recordLastOpenedProject(projectId)

        set((state) => {
          const navigation = navigationState(state, 'user', {
            view: 'workspace',
            activeProjectId: projectId
          })
          return {
            ...navigation,
            pendingWslSupportPrefill: {
              projectId,
              doc,
              setupSessionToken,
              requestId: navigation.explicitNavigationRevision
            }
          }
        })
        usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
        syncPreviewScopeToSelection()
        return true
      }
    )
  },

  consumeWslSupportPrefill: (expectedRequestId) =>
    set((state) =>
      expectedRequestId === undefined ||
      state.pendingWslSupportPrefill?.requestId === expectedRequestId
        ? { pendingWslSupportPrefill: undefined }
        : {}
    ),

  startSomaResearchDraft: (projectId, doc, origin = 'user') => {
    if (!isActiveProject(projectId)) return false
    return requestPreviewLeaveForNavigation(
      { view: 'workspace', projectId, sessionId: null },
      () => {
        if (!isActiveProject(projectId)) return false
        useSessionStore.getState().clearSelection()
        if (origin === 'user') recordLastOpenedProject(projectId)

        set((state) => {
          const navigation = navigationState(state, origin, {
            view: 'workspace',
            activeProjectId: projectId
          })
          return {
            ...navigation,
            pendingSomaResearchPrefill: {
              projectId,
              doc,
              requestId: navigation.explicitNavigationRevision
            }
          }
        })
        usePreviewWorkbenchStore.getState().activateProject(projectId, undefined, true)
        syncPreviewScopeToSelection()
        return true
      }
    )
  },

  startGlobalSomaResearchDraft: (doc, origin = 'user') => {
    return requestPreviewLeaveForNavigation({ view: 'workspace' }, () => {
      useSessionStore.getState().clearSelection()
      set((state) => ({
        view: 'workspace',
        activeProjectId: undefined,
        isSomaGlobalResearchDraft: true,
        pendingLiteraturePdfImport: undefined,
        pendingCustomizePrefill: undefined,
        pendingLiteratureReviewPrefill: undefined,
        pendingWslSupportPrefill: undefined,
        pendingSomaResearchPrefill: {
          projectId: undefined,
          doc,
          requestId: state.explicitNavigationRevision + 1
        },
        userNavigationRevision:
          origin === 'user' ? state.userNavigationRevision + 1 : state.userNavigationRevision,
        explicitNavigationRevision:
          origin === 'automatic'
            ? state.explicitNavigationRevision
            : state.explicitNavigationRevision + 1
      }))
      usePreviewWorkbenchStore.getState().syncActiveScope(previewScopeKey(draftPreviewScope()))
      return true
    })
  },

  consumeSomaResearchPrefill: (expectedRequestId) => {
    const pending = get().pendingSomaResearchPrefill
    if (expectedRequestId !== undefined && pending?.requestId !== expectedRequestId) {
      return
    }
    set({ pendingSomaResearchPrefill: undefined })
    if (pending) {
      for (const observer of somaResearchPrefillConsumers) observer(pending)
    }
  },

  requestProjectCreation: () => {
    requestPreviewLeaveForNavigation({ view: 'home' }, () =>
      set((state) => ({
        ...navigationState(state, 'user', { view: 'home' }),
        pendingProjectCreation: true
      }))
    )
  },

  requestWslSetupProjectCreation: () => {
    set((state) => ({
      ...navigationState(state, 'user', { view: 'home' }),
      pendingProjectCreation: true,
      pendingWslSetupAfterProjectCreation: true
    }))
  },

  consumeProjectCreation: () => set({ pendingProjectCreation: false }),
  consumeWslSetupProjectCreation: () => set({ pendingWslSetupAfterProjectCreation: false }),

  // Mentions never route between Projects. Keeping this guard at the Navigation boundary prevents a
  // dialog caller from leaking an Artifact locator into whichever composer happens to mount next.
  requestArtifactMention: (file) =>
    set((state) =>
      state.view === 'workspace' && state.activeProjectId === file.projectId
        ? { pendingArtifactMention: file }
        : state
    ),

  consumeArtifactMention: () => {
    const file = get().pendingArtifactMention
    set({ pendingArtifactMention: undefined })
    return file
  },

  consumeLiteratureItem: (expectedItemId) => {
    const itemId = get().pendingLiteratureItemId
    if (expectedItemId !== undefined && itemId !== expectedItemId) return undefined
    set({ pendingLiteratureItemId: undefined, pendingLiteratureAnnotation: undefined })
    return itemId
  },

  consumeLiteratureLibrarySection: () => {
    const section = get().pendingLiteratureLibrarySection
    set({ pendingLiteratureLibrarySection: undefined })
    return section
  },

  consumeLiteratureProject: (expectedProjectId) => {
    const projectId = get().pendingLiteratureProjectId
    if (expectedProjectId !== undefined && projectId !== expectedProjectId) return undefined
    set({ pendingLiteratureProjectId: undefined })
    return projectId
  },

  consumeLiteraturePdfImport: (source) => {
    if (get().pendingLiteraturePdfImport !== source) return undefined
    set({ pendingLiteraturePdfImport: undefined })
    return source
  },

  consumeLiteratureCollection: (expectedCollectionId) => {
    const collectionId = get().pendingLiteratureCollectionId
    if (expectedCollectionId !== undefined && collectionId !== expectedCollectionId)
      return undefined
    set({ pendingLiteratureCollectionId: undefined })
    return collectionId
  },

  setArtifactMentionAvailability: (availability) =>
    set({ artifactMentionAvailability: availability })
}))

// Notification surfaces can appear before the startup Project query finishes. Wait for an
// authoritative list before accepting or rejecting the target so a transient empty cache neither
// loses a valid click nor consumes a notification for a deleted or archived Project.
export const openNotificationProject = async (
  projectId: string,
  afterNavigate?: () => void
): Promise<boolean> => {
  const projectState = useProjectStore.getState()
  if (!projectState.isLoaded || projectState.loadError !== undefined) {
    await projectState.loadProjects()
  }

  const loadedProjectState = useProjectStore.getState()
  if (!loadedProjectState.isLoaded || loadedProjectState.loadError !== undefined) return false

  return useNavigationStore.getState().openProject(projectId, 'notification', afterNavigate)
}

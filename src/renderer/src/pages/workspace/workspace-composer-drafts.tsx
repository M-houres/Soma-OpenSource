import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE } from '@/lib/soma-research-draft'

import { docIsEmpty } from './composer/composer-doc'
import { observeComposerDraftChanges, readComposerDraftProjectIds } from './composer-draft-storage'
import type { ComposerDraft } from './composer-contract'

type ComposerDraftOwner = {
  draftsRef: { current: Record<string, ComposerDraft> }
  activeDraftsRef: { current: Record<string, ComposerDraft> }
  versionsRef: { current: Record<string, number> }
  deletedDraftKeysRef: { current: Set<string> }
}

const createDraftOwner = (): ComposerDraftOwner => ({
  draftsRef: { current: {} as Record<string, ComposerDraft> },
  activeDraftsRef: { current: {} as Record<string, ComposerDraft> },
  versionsRef: { current: {} as Record<string, number> },
  deletedDraftKeysRef: { current: new Set<string>() }
})

const ComposerDraftsContext = createContext<ComposerDraftOwner | null>(null)

// Live owner survives route changes. Web refresh snapshots are saved by composer-draft-storage.
export const WorkspaceComposerDraftsProvider = ({
  children
}: {
  children?: ReactNode
}): ReactElement => {
  const [owner] = useState(createDraftOwner)
  return <ComposerDraftsContext.Provider value={owner}>{children}</ComposerDraftsContext.Provider>
}

// The context and its hook form one small owner module.
// eslint-disable-next-line react-refresh/only-export-components
export const useWorkspaceComposerDrafts = (): ComposerDraftOwner => {
  const owner = useContext(ComposerDraftsContext)
  const [localOwner] = useState(createDraftOwner)
  return owner ?? localOwner
}

const composerDraftHasContent = (draft: ComposerDraft | undefined): boolean =>
  draft !== undefined &&
  (!docIsEmpty(draft.doc) ||
    draft.annotations.length > 0 ||
    draft.attachments.length > 0 ||
    draft.attachmentTransfers.length > 0)

const draftProjectIdsFrom = (drafts: Record<string, ComposerDraft>): ReadonlySet<string> => {
  const projectIds = new Set<string>(readComposerDraftProjectIds())
  for (const [key, draft] of Object.entries(drafts)) {
    if (!key.startsWith('new:') || !composerDraftHasContent(draft)) continue
    const projectId = key.slice('new:'.length)
    if (projectId !== SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE) projectIds.add(projectId)
  }
  projectIds.delete(SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE)
  return projectIds
}

const sameProjectIds = (left: ReadonlySet<string>, right: ReadonlySet<string>): boolean =>
  left.size === right.size && [...left].every((projectId) => right.has(projectId))

// eslint-disable-next-line react-refresh/only-export-components
export const useObservedWorkspaceComposerDrafts = (): ComposerDraftOwner & {
  draftProjectIds: ReadonlySet<string>
  globalDraftHasContent: boolean
} => {
  const owner = useWorkspaceComposerDrafts()
  const { draftsRef, activeDraftsRef } = owner
  const [draftProjectIds, setDraftProjectIds] = useState<ReadonlySet<string>>(() => new Set())
  const [globalDraftHasContent, setGlobalDraftHasContent] = useState(false)

  useLayoutEffect(() => {
    const sync = (): void => {
      const liveDrafts = { ...draftsRef.current, ...activeDraftsRef.current }
      const next = draftProjectIdsFrom(liveDrafts)
      setDraftProjectIds((current) => (sameProjectIds(current, next) ? current : next))
      const nextGlobalDraftHasContent = composerDraftHasContent(
        liveDrafts[`new:${SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE}`]
      )
      setGlobalDraftHasContent((current) =>
        current === nextGlobalDraftHasContent ? current : nextGlobalDraftHasContent
      )
    }
    const unsubscribe = observeComposerDraftChanges(sync)
    // The route being left parks its draft during layout cleanup, after the next page rendered.
    sync()
    return unsubscribe
  }, [activeDraftsRef, draftsRef])

  return { ...owner, draftProjectIds, globalDraftHasContent }
}

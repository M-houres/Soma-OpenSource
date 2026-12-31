import { useNavigationStore } from '@/stores/navigation-store'
import {
  activePreviewScope,
  usePreviewWorkbenchStore,
  type PreviewScope,
  type PreviewToolItem
} from '@/stores/preview-workbench-store'
import { useSessionStore, type ChatSession } from '@/stores/session-store'
import type { SessionDiscussionCapture } from './replay/replay-context'

export const loadSessionDiscussionContext = async (
  projectId: string,
  sessionId: string,
  signal?: AbortSignal
): Promise<SessionDiscussionCapture | undefined> => {
  const [{ loadReplayDocument }, { captureDiscussionSession }] = await Promise.all([
    import('@/lib/replay'),
    import('./replay/replay-context')
  ])
  const document = await loadReplayDocument(window.api, { projectId, sessionId }, { signal })
  return captureDiscussionSession(document)
}

// The pane belongs to the destination workspace; archive reads always use the source identity.
export const createSessionReplayItem = (
  projectId: string,
  sourceSessionId: string,
  title: string,
  workspaceProjectId = projectId,
  scope: PreviewScope = activePreviewScope(useSessionStore.getState().selectedSessionId)
): PreviewToolItem => ({
  id: `tool:${sourceSessionId}:replay`,
  type: 'tool',
  toolKind: 'replay',
  projectId: workspaceProjectId,
  sessionId: sourceSessionId,
  scope,
  replaySourceProjectId: projectId,
  replaySourceSessionId: sourceSessionId,
  title
})

type SessionReplaySource = Pick<ChatSession, 'id' | 'projectId' | 'title'>

// Every Soma entry point activates the same Preview workbench item. The replay document, panel,
// evidence, notebook, reviewer, fullscreen state, and progress checkpointing remain upstream-owned.
export const activateSessionReplay = (
  source: SessionReplaySource,
  workspaceProjectId = source.projectId
): PreviewToolItem => {
  const item = createSessionReplayItem(
    source.projectId,
    source.id,
    source.title,
    workspaceProjectId
  )
  usePreviewWorkbenchStore.getState().upsertAndActivateItem(item)
  return item
}

// Opens the source conversation first, then mounts replay inside that same workspace. The
// afterNavigate callback also runs after any dirty-preview confirmation, so a deferred navigation
// cannot activate a replay tab in the wrong Project.
export const openSessionReplay = (source: SessionReplaySource): boolean => {
  const navigation = useNavigationStore.getState()
  const sessionStore = useSessionStore.getState()
  if (
    navigation.view === 'workspace' &&
    navigation.activeProjectId === source.projectId &&
    sessionStore.selectedSessionId === source.id
  ) {
    activateSessionReplay(source)
    return true
  }

  return useNavigationStore
    .getState()
    .openSession(source.projectId, source.id, 'user', () => activateSessionReplay(source))
}

import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { sessionRevision } from '../../../../shared/session-persistence'
import { useArchiveUndoStore } from '@/stores/archive-undo-store'
import { useSessionStore, type ChatSession } from '@/stores/session-store'
import { deleteSession as deletePersistedSession } from '@/lib/session-persistence/session-persistence'
import { DeleteSessionDialog } from '@/pages/workspace/DeleteSessionDialog'
import { EditSessionDialog } from '@/pages/workspace/EditSessionDialog'
import { SessionDiscussionDialog } from '@/pages/workspace/SessionDiscussionDialog'
import {
  createSessionActionBindings,
  type SessionActionOptions
} from '@/pages/workspace/session-action-menu'
import { projectPresentedSessionActionability } from '@/pages/workspace/session-wait-reason'
import { useWorkspaceSessionDetailsController } from '@/pages/workspace/workspace-session-details-controller'
import {
  loadSessionDiscussionContext,
  openSessionReplay
} from '@/pages/workspace/workspace-session-actions'
import type { SessionDiscussionCapture } from '@/pages/workspace/replay/replay-context'

type SomaSessionActionsOptions = Readonly<{
  projectName: string
  canMutate: boolean
  canDelete: boolean
}>

export const useSomaSessionActions = ({
  projectName,
  canMutate,
  canDelete
}: SomaSessionActionsOptions): {
  bindings: ReturnType<typeof createSessionActionBindings>
  actionError: string | undefined
  reportActionError: (error: unknown) => void
  dialogs: ReactNode
} => {
  const { t } = useTranslation()
  const [discussionCapture, setDiscussionCapture] = useState<SessionDiscussionCapture>()
  const [deleteTarget, setDeleteTarget] = useState<ChatSession>()
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<'runtime' | 'persistence' | 'unknown'>()
  const [actionError, setActionError] = useState<string>()
  const updateSessionArchive = useSessionStore((state) => state.updateSessionArchive)
  const enqueueSessionArchive = useArchiveUndoStore((state) => state.enqueueSession)
  const details = useWorkspaceSessionDetailsController(true, () =>
    setActionError(t('Could not load this session for editing.'))
  )

  const options: SessionActionOptions = {
    canMutateConversations: canMutate,
    canDeleteConversations: canDelete,
    canDownloadArtifacts: false,
    canArchiveSession: (target) =>
      canMutate &&
      target.archivedAt === undefined &&
      projectPresentedSessionActionability(target).actions.archive.allowed,
    onTogglePin: (target) => useSessionStore.getState().togglePinned(target.id),
    onRenameSession: details.open,
    onViewReplay: openSessionReplay,
    onDiscussSession: async (target) => {
      const context = await loadSessionDiscussionContext(target.projectId, target.id)
      if (!context) throw new Error(t('No recorded steps are available.'))
      setDiscussionCapture(context)
    },
    onArchiveSession: (target) => {
      void updateSessionArchive({
        projectId: target.projectId,
        sessionId: target.id,
        archived: true,
        expectedRevision: sessionRevision(target)
      })
        .then((archived) => enqueueSessionArchive(archived))
        .catch((error: unknown) =>
          setActionError(
            error instanceof Error ? error.message : t('Could not archive this session.')
          )
        )
    },
    onDeleteSession: setDeleteTarget
  }

  const bindings = createSessionActionBindings(options)

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget || isDeleting) return
    setIsDeleting(true)
    setDeleteError(undefined)
    const targetId = deleteTarget.id
    try {
      const result = await deletePersistedSession({
        projectId: deleteTarget.projectId,
        sessionId: targetId
      })
      if (result.status === 'deleted') {
        useSessionStore.getState().deleteSession(targetId)
        setDeleteTarget(undefined)
        return
      }
      setDeleteError(result.reason)
    } catch {
      setDeleteError('unknown')
    } finally {
      setIsDeleting(false)
    }
  }

  const dialogs = (
    <>
      <EditSessionDialog
        session={details.dialog?.session}
        titleDraft={details.dialog?.titleDraft ?? ''}
        descriptionDraft={details.dialog?.descriptionDraft ?? ''}
        isSaving={details.dialog?.isSaving}
        error={details.dialog?.error}
        onTitleDraftChange={details.changeTitle}
        onDescriptionDraftChange={details.changeDescription}
        onCancel={details.close}
        onConfirmEdit={details.confirm}
      />
      <DeleteSessionDialog
        session={deleteTarget}
        projectName={projectName}
        canDelete={canDelete}
        isDeleting={isDeleting}
        error={deleteError}
        onCancel={() => {
          if (!isDeleting) {
            setDeleteTarget(undefined)
            setDeleteError(undefined)
          }
        }}
        onConfirmDelete={() => void confirmDelete()}
      />
      {discussionCapture ? (
        <SessionDiscussionDialog
          context={discussionCapture}
          onClose={() => setDiscussionCapture(undefined)}
        />
      ) : null}
    </>
  )

  return {
    bindings,
    actionError,
    reportActionError: (error: unknown) =>
      setActionError(error instanceof Error ? error.message : String(error)),
    dialogs
  }
}

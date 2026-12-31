import { MessageSquareText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  ActionMenuProvider,
  ActionMenuTarget,
  type ActionMenuRecipeEntry
} from '@/components/action-menu'
import {
  SESSION_ACTION_CATALOG,
  type SessionActionId,
  type SessionActionInvocation
} from '@/pages/workspace/session-action-menu'
import { SessionActionDropdown } from '@/pages/workspace/SessionActionDropdown'
import { projectPresentedSessionActionability } from '@/pages/workspace/session-wait-reason'
import type { ChatSession } from '@/stores/session-store'

import { useSomaSessionActions } from './soma-session-actions'

const PROJECT_SESSION_RECIPE = [
  { kind: 'action', action: 'view-replay' },
  { kind: 'action', action: 'discuss' },
  { kind: 'separator' },
  { kind: 'action', action: 'edit' },
  { kind: 'action', action: 'toggle-pin' },
  { kind: 'separator' },
  { kind: 'action', action: 'archive' },
  { kind: 'action', action: 'delete' }
] as const satisfies readonly ActionMenuRecipeEntry<SessionActionId>[]

export const SomaProjectSessionRow = ({
  session,
  projectName,
  timeLabel,
  canMutate,
  canDelete,
  onOpen
}: {
  session: ChatSession
  projectName: string
  timeLabel: string
  canMutate: boolean
  canDelete: boolean
  onOpen: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const presentedStatus = projectPresentedSessionActionability(session).presentedStatus
  const { bindings, actionError, reportActionError, dialogs } = useSomaSessionActions({
    projectName,
    canMutate,
    canDelete
  })
  const invocation: SessionActionInvocation = { session, presentedStatus }

  return (
    <>
      <ActionMenuProvider
        testId="soma-project-session-action-menu"
        contentClassName="min-w-[10rem]"
        onActionError={reportActionError}
      >
        <ActionMenuTarget<SessionActionId, SessionActionInvocation>
          asChild
          targetId={`soma-project-session:${session.id}`}
          identityKey={`${session.id}:${session.updatedAt}:${presentedStatus}`}
          invocation={invocation}
          catalog={SESSION_ACTION_CATALOG}
          recipe={PROJECT_SESSION_RECIPE}
          bindings={bindings}
          compact={false}
        >
          <div className="group relative flex w-full min-w-0 items-center rounded-md text-text-100 hover:bg-bg-200">
            <button
              type="button"
              data-slot="session-open-button"
              onClick={onOpen}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 pr-8 text-left"
            >
              <MessageSquareText
                className="size-3.5 shrink-0 text-text-300"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate text-xs">{session.title}</span>
              <span className="shrink-0 text-xs text-text-300">{timeLabel}</span>
            </button>
            <SessionActionDropdown
              title={session.title}
              renderLabel={(entry, translatedLabel) => {
                if (entry.action === 'edit') return t('Rename')
                if (entry.action === 'archive') return t('Archive', { context: 'verb' })
                return translatedLabel
              }}
            />
          </div>
        </ActionMenuTarget>
      </ActionMenuProvider>
      {actionError ? (
        <p role="alert" className="px-2 py-1 text-xs text-danger-000">
          {actionError}
        </p>
      ) : null}
      {dialogs}
    </>
  )
}

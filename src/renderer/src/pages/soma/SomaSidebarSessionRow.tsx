import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ActionMenuTarget } from '@/components/action-menu'
import {
  SESSION_ACTION_CATALOG,
  SESSION_ACTION_RECIPE,
  type SessionActionId,
  type SessionActionInvocation
} from '@/pages/workspace/session-action-menu'
import { SessionActionDropdown } from '@/pages/workspace/SessionActionDropdown'
import {
  sessionStatusDotClassName,
  sessionStatusLabelKeys
} from '@/pages/workspace/session-row-status'
import { cn } from '@/lib/utils'
import type { ChatSession, SessionStatus } from '@/stores/session-store'

import { useSomaSessionActionability } from './soma-session-actionability'
import { useSomaSessionActions } from './soma-session-actions'

type SomaSidebarSessionRowContentProps = Readonly<{
  session: ChatSession
  presentedStatus: SessionStatus
  imported: boolean
  active: boolean
  onOpen: () => void
  dropdown?: React.ReactNode
}>

export const SomaSidebarSessionRowContent = ({
  session,
  presentedStatus,
  imported,
  active,
  onOpen,
  dropdown
}: SomaSidebarSessionRowContentProps): React.JSX.Element => {
  const { t } = useTranslation()
  return (
    <div
      data-session-id={session.id}
      className={cn(
        'group relative flex w-full min-w-0 items-center rounded-md',
        active ? 'bg-bg-300 text-text-000' : 'text-text-100 hover:bg-bg-300/70 hover:text-text-000'
      )}
    >
      <button
        type="button"
        data-slot="session-open-button"
        title={imported ? t('Read-only') : session.title || t('New research')}
        aria-current={active ? 'page' : undefined}
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 pr-7 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className="inline-flex size-3 shrink-0 items-center justify-center"
          aria-hidden="true"
        >
          <span
            className={cn(
              'size-[7px] shrink-0 rounded-full',
              sessionStatusDotClassName[presentedStatus]
            )}
          />
        </span>
        <span className="sr-only">
          {t('Session status: {{status}}', {
            status: t(sessionStatusLabelKeys[presentedStatus])
          })}
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[13.5px]',
            presentedStatus !== 'idle' && 'font-semibold'
          )}
        >
          {session.title || t('New research')}
        </span>
        {imported ? (
          <span
            role="img"
            aria-label={t('Read-only')}
            className="inline-flex size-4 shrink-0 items-center justify-center text-text-200"
          >
            <Lock className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </span>
        ) : null}
      </button>
      {dropdown}
    </div>
  )
}

export const SomaSidebarSessionRow = ({
  session,
  presentedStatus,
  imported,
  active,
  projectName,
  onOpen,
  mobileMode = false
}: {
  session: ChatSession
  presentedStatus: SessionStatus
  imported: boolean
  active: boolean
  projectName: string
  onOpen: () => void
  mobileMode?: boolean
}): React.JSX.Element => {
  const { t } = useTranslation()
  const { canMutate, canDelete } = useSomaSessionActionability()
  const { bindings, actionError, dialogs } = useSomaSessionActions({
    projectName,
    canMutate,
    canDelete
  })
  const invocation: SessionActionInvocation = { session, presentedStatus }

  return (
    <>
      <ActionMenuTarget<SessionActionId, SessionActionInvocation>
        asChild
        targetId={`soma-session:${session.id}`}
        identityKey={`${session.id}:${session.updatedAt}:${presentedStatus}`}
        invocation={invocation}
        catalog={SESSION_ACTION_CATALOG}
        recipe={SESSION_ACTION_RECIPE}
        bindings={bindings}
        compact={false}
      >
        <SomaSidebarSessionRowContent
          session={session}
          presentedStatus={presentedStatus}
          imported={imported}
          active={active}
          onOpen={onOpen}
          dropdown={
            <SessionActionDropdown
              title={session.title}
              mobileMode={mobileMode}
              renderLabel={(entry, translatedLabel) =>
                entry.action === 'edit'
                  ? t('Rename')
                  : entry.action === 'archive'
                    ? t('Archive', { context: 'verb' })
                    : translatedLabel
              }
            />
          }
        />
      </ActionMenuTarget>
      {actionError ? (
        <p role="alert" className="px-2 py-1 text-xs text-danger-000">
          {actionError}
        </p>
      ) : null}
      {dialogs}
    </>
  )
}

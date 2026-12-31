import type { ChatSession, SessionStatus } from '@/stores/session-store'
import { sessionWaitReasonLabelKeys } from '@/lib/session-wait-reason-labels'
import type { SessionPendingInteractionFacts } from '@/hooks/useSessionPendingInteractions'

import { projectPresentedSessionActionability } from './session-wait-reason'

export const sessionStatusDotClassName: Record<SessionStatus, string> = {
  idle: 'border border-text-100 bg-transparent',
  running: 'bg-session-running ring-2 ring-session-running/20',
  'waiting-for-user': 'bg-session-waiting ring-2 ring-session-waiting/25',
  'waiting-permission': 'bg-session-waiting ring-2 ring-session-waiting/25',
  'waiting-plan-approval': 'bg-session-waiting ring-2 ring-session-waiting/25',
  error: 'bg-destructive'
}

export const sessionStatusLabelKeys = {
  idle: 'Idle',
  running: 'Running',
  ...sessionWaitReasonLabelKeys,
  error: 'Error'
} as const satisfies Record<SessionStatus, string>

export const getPresentedSessionStatus = (
  session: ChatSession,
  credentialPendingSessionIds: ReadonlySet<string>,
  pendingInteractionFactsBySession: ReadonlyMap<string, SessionPendingInteractionFacts>
): SessionStatus => {
  const projection = projectPresentedSessionActionability(session, {
    ...pendingInteractionFactsBySession.get(session.id),
    credentialPending:
      credentialPendingSessionIds.has(session.id) ||
      pendingInteractionFactsBySession.get(session.id)?.credentialPending === true
  })
  return projection.activity === 'inactive' && projection.attention
    ? 'error'
    : projection.presentedStatus
}

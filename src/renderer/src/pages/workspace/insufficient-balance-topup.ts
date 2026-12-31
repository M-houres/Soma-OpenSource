import type { TurnOutcome } from '../../../../shared/session-persistence'

import { isInsufficientBalanceRunFailure } from './error-report'

export type InsufficientBalanceTopUpTracker = Readonly<{
  accountId?: string
  sessionId?: string
  handledPromptMessageId?: string
  handledError?: string
}>

export type InsufficientBalanceTopUpObservation = Readonly<{
  accountId?: string
  sessionId?: string
  promptMessageId?: string
  outcome?: Exclude<TurnOutcome, { kind: 'completed' }>
  error?: string | null
}>

let promptedAccountId: string | undefined

// Soma remembers the last account it prompted at module scope. Keeping this outside the React
// tree prevents an unmount/remount of the conversation panel from opening the payment page again.
export const claimInsufficientBalanceTopUpPrompt = (accountId: string): boolean => {
  if (promptedAccountId === accountId) return false
  promptedAccountId = accountId
  return true
}

export const resetInsufficientBalanceTopUpPromptForTests = (): void => {
  promptedAccountId = undefined
}

export const advanceInsufficientBalanceTopUp = (
  tracker: InsufficientBalanceTopUpTracker,
  observation: InsufficientBalanceTopUpObservation
): { tracker: InsufficientBalanceTopUpTracker; openTopUp: boolean } => {
  const accountId = observation.accountId ?? 'local'
  const outcomeError =
    observation.outcome?.kind === 'failed' ? observation.outcome.error : undefined
  const failureError = isInsufficientBalanceRunFailure(observation.error)
    ? observation.error?.trim()
    : isInsufficientBalanceRunFailure(outcomeError)
      ? outcomeError?.trim()
      : undefined
  const failedPromptMessageId = failureError ? observation.promptMessageId : undefined

  // Opening a saved Session with an old failed turn must not surprise the user with a modal. Treat the
  // first observation of each Session as the baseline, then react only to a new insufficient-balance
  // failure that appears afterwards.
  if (tracker.accountId !== accountId || tracker.sessionId !== observation.sessionId) {
    return {
      tracker: {
        ...tracker,
        accountId,
        sessionId: observation.sessionId,
        handledPromptMessageId: failedPromptMessageId,
        handledError: failureError
      },
      openTopUp: false
    }
  }

  if (!failureError) {
    return {
      tracker:
        tracker.handledPromptMessageId === undefined && tracker.handledError === undefined
          ? tracker
          : { ...tracker, handledPromptMessageId: undefined, handledError: undefined },
      openTopUp: false
    }
  }

  if (
    failedPromptMessageId !== undefined &&
    tracker.handledPromptMessageId === failedPromptMessageId
  ) {
    return { tracker, openTopUp: false }
  }
  // The composer can surface the same failure before the turn outcome is projected. Do not open a
  // second dialog when the prompt id arrives later for an error that was already handled.
  if (
    tracker.handledPromptMessageId === undefined &&
    tracker.handledError !== undefined &&
    tracker.handledError === failureError
  ) {
    return { tracker, openTopUp: false }
  }
  if (!failedPromptMessageId && tracker.handledError === failureError) {
    return { tracker, openTopUp: false }
  }
  return {
    tracker: {
      ...tracker,
      handledPromptMessageId: failedPromptMessageId,
      handledError: failureError
    },
    openTopUp: true
  }
}

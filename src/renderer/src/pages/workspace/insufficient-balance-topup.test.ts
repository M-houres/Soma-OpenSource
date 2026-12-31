import { beforeEach, describe, expect, it } from 'vitest'

import type { TurnOutcome } from '../../../../shared/session-persistence'

import {
  advanceInsufficientBalanceTopUp,
  claimInsufficientBalanceTopUpPrompt,
  resetInsufficientBalanceTopUpPromptForTests,
  type InsufficientBalanceTopUpTracker
} from './insufficient-balance-topup'

const failed = (error: string): Extract<TurnOutcome, { kind: 'failed' }> => ({
  kind: 'failed',
  settledAt: 1,
  error
})

describe('advanceInsufficientBalanceTopUp', () => {
  beforeEach(resetInsufficientBalanceTopUpPromptForTests)

  it('does not reopen an existing failure when a Session is first shown', () => {
    let result = advanceInsufficientBalanceTopUp(
      {},
      {
        accountId: 'account-1',
        sessionId: 'session-1',
        promptMessageId: 'prompt-1',
        outcome: failed('insufficient_balance')
      }
    )
    expect(result.openTopUp).toBe(false)

    result = advanceInsufficientBalanceTopUp(result.tracker, {
      accountId: 'account-1',
      sessionId: 'session-1',
      promptMessageId: 'prompt-1',
      outcome: failed('insufficient_balance')
    })
    expect(result.openTopUp).toBe(false)
  })

  it('reports a new failed prompt while the process prompt gate handles account deduplication', () => {
    let tracker: InsufficientBalanceTopUpTracker = {
      accountId: 'account-1',
      sessionId: 'session-1',
      handledPromptMessageId: 'prompt-1'
    }

    let result = advanceInsufficientBalanceTopUp(tracker, {
      accountId: 'account-1',
      sessionId: 'session-1',
      promptMessageId: 'prompt-2',
      outcome: failed('The credit balance is insufficient.')
    })
    expect(result.openTopUp).toBe(true)
    tracker = result.tracker

    result = advanceInsufficientBalanceTopUp(tracker, {
      accountId: 'account-1',
      sessionId: 'session-1',
      promptMessageId: 'prompt-3',
      outcome: failed('The credit balance is insufficient.')
    })
    expect(result.openTopUp).toBe(true)
  })

  it('does not reopen when the same failure arrives from the composer and then the turn outcome', () => {
    let result = advanceInsufficientBalanceTopUp(
      { accountId: 'account-1', sessionId: 'session-1' },
      { accountId: 'account-1', sessionId: 'session-1', error: 'insufficient_balance' }
    )
    expect(result.openTopUp).toBe(true)

    result = advanceInsufficientBalanceTopUp(result.tracker, {
      accountId: 'account-1',
      sessionId: 'session-1',
      promptMessageId: 'prompt-1',
      outcome: failed('insufficient_balance'),
      error: 'insufficient_balance'
    })
    expect(result.openTopUp).toBe(false)
  })

  it('ignores ordinary failures and resets when the active Session changes', () => {
    let tracker: InsufficientBalanceTopUpTracker = {
      accountId: 'account-1',
      sessionId: 'session-1',
      handledPromptMessageId: 'prompt-1'
    }

    let result = advanceInsufficientBalanceTopUp(tracker, {
      accountId: 'account-1',
      sessionId: 'session-1',
      promptMessageId: 'prompt-2',
      outcome: failed('Provider timed out.')
    })
    expect(result.openTopUp).toBe(false)
    tracker = result.tracker

    result = advanceInsufficientBalanceTopUp(tracker, {
      accountId: 'account-1',
      sessionId: 'session-2',
      promptMessageId: 'prompt-3',
      outcome: failed('insufficient_balance')
    })
    expect(result.openTopUp).toBe(false)

    result = advanceInsufficientBalanceTopUp(result.tracker, {
      accountId: 'account-1',
      sessionId: 'session-2',
      promptMessageId: 'prompt-4',
      outcome: failed('insufficient_balance')
    })
    expect(result.openTopUp).toBe(true)
  })

  it('prompts again after switching to a different account', () => {
    let result = advanceInsufficientBalanceTopUp(
      {
        accountId: 'account-1',
        sessionId: 'session-1',
        handledPromptMessageId: 'prompt-1'
      },
      {
        accountId: 'account-2',
        sessionId: 'session-2',
        promptMessageId: 'prompt-2',
        outcome: failed('insufficient_balance')
      }
    )
    expect(result.openTopUp).toBe(false)

    result = advanceInsufficientBalanceTopUp(result.tracker, {
      accountId: 'account-2',
      sessionId: 'session-2',
      promptMessageId: 'prompt-3',
      outcome: failed('insufficient_balance')
    })
    expect(result.openTopUp).toBe(true)
  })
})

describe('claimInsufficientBalanceTopUpPrompt', () => {
  beforeEach(resetInsufficientBalanceTopUpPromptForTests)

  it('prompts once per account for the lifetime of the process', () => {
    expect(claimInsufficientBalanceTopUpPrompt('account-1')).toBe(true)
    expect(claimInsufficientBalanceTopUpPrompt('account-1')).toBe(false)
    expect(claimInsufficientBalanceTopUpPrompt('account-2')).toBe(true)
    expect(claimInsufficientBalanceTopUpPrompt('account-2')).toBe(false)
    expect(claimInsufficientBalanceTopUpPrompt('account-1')).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'

import { resolveStartupView, type StartupGateInput } from './startup-gate'

const input = (patch: Partial<StartupGateInput> = {}): StartupGateInput => ({
  onboardingDone: false,
  accountState: 'authenticated',
  ...patch
})

describe('resolveStartupView', () => {
  it('opens the product for a first-time visitor instead of blocking on setup', () => {
    expect(resolveStartupView(input())).toBe('app')
  })

  it('opens the app immediately for completed users', () => {
    expect(resolveStartupView(input({ onboardingDone: true }))).toBe('app')
  })

  it('does not turn a pending account check into a launch blocker', () => {
    expect(resolveStartupView(input({ accountState: 'checking' }))).toBe('app')
  })

  it.each(['signed-out', 'unavailable'] as const)(
    'lets a visitor browse the product while the account state is %s',
    (accountState) => {
      expect(resolveStartupView(input({ onboardingDone: true, accountState }))).toBe('app')
    }
  )
})

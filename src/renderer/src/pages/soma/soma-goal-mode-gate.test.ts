import { describe, expect, it } from 'vitest'

import { isSomaGoalModeEnabled, resolveGoalModeEnabled } from './soma-goal-mode-gate'

describe('isSomaGoalModeEnabled', () => {
  it('stays disabled for the public 1.4 build regardless of server configuration', () => {
    expect(isSomaGoalModeEnabled(undefined)).toBe(false)
    expect(isSomaGoalModeEnabled({ features: {} })).toBe(false)
    expect(isSomaGoalModeEnabled({ features: { goalMode: true } })).toBe(false)
  })

  it('lets an enabled build honour an explicit server-side switch', () => {
    expect(resolveGoalModeEnabled(true, undefined)).toBe(true)
    expect(resolveGoalModeEnabled(true, { features: { goalMode: true } })).toBe(true)
    expect(resolveGoalModeEnabled(true, { features: { goalMode: false } })).toBe(false)
  })
})

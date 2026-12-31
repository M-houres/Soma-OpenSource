import { describe, expect, it } from 'vitest'

import type { SomaCommerceBalanceSummary } from '../../../../shared/soma-commerce'

import { somaTrialState } from './soma-points'

type Trial = NonNullable<SomaCommerceBalanceSummary['trial']>

const trial = (patch: Partial<Trial>): Trial => ({
  pointsGranted: 2_000,
  pointsRemaining: 0,
  expiresAt: '2026-12-01T00:00:00.000Z',
  eligibleModelKeys: [],
  active: false,
  ...patch
})

describe('somaTrialState', () => {
  it('keeps an active grant active even when it has already been spent', () => {
    expect(somaTrialState(trial({ active: true }), Date.parse('2026-11-27T00:00:00.000Z'))).toBe(
      'active'
    )
  })

  it('distinguishes a spent grant from an expired grant', () => {
    const now = Date.parse('2026-11-27T00:00:00.000Z')
    expect(somaTrialState(trial({ expiresAt: '2026-12-01T00:00:00.000Z' }), now)).toBe('used_up')
    expect(somaTrialState(trial({ expiresAt: '2026-11-01T00:00:00.000Z' }), now)).toBe('expired')
  })
})

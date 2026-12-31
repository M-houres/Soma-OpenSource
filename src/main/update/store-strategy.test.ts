import { describe, expect, it } from 'vitest'

import { StoreUpdateStrategy } from './store-strategy'

describe('StoreUpdateStrategy', () => {
  it('never exposes an installer update and reports store ownership', async () => {
    const strategy = new StoreUpdateStrategy('4.5.7')
    const initial = strategy.getStatus()

    expect(initial).toEqual({
      state: 'up-to-date',
      current: '4.5.7',
      managedByStore: true
    })
    await expect(strategy.check()).resolves.toBe(initial)
    await expect(strategy.recheck()).resolves.toBe(initial)
    await expect(strategy.download()).resolves.toBe(initial)
    await expect(strategy.cancel()).resolves.toBe(initial)
    await expect(strategy.apply()).resolves.toBe(initial)
  })
})

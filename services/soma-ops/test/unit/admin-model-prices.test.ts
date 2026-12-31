import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../src/lib/errors.js'
import { assertImmediateModelPriceEffectiveAt } from '../../src/routes/admin-model-prices.js'

describe('admin model price effective time', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('allows immediate and past effective times', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-31T08:00:00.000Z'))

    expect(() =>
      assertImmediateModelPriceEffectiveAt(new Date('2026-10-31T08:00:00.000Z'))
    ).not.toThrow()
    expect(() =>
      assertImmediateModelPriceEffectiveAt(new Date('2026-10-31T07:59:00.000Z'))
    ).not.toThrow()
  })

  it('rejects a scheduling gap that would disable the model', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-31T08:00:00.000Z'))

    try {
      assertImmediateModelPriceEffectiveAt(new Date('2026-10-31T08:01:00.000Z'))
      throw new Error('Expected the future effective time to be rejected')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({
        statusCode: 400,
        code: 'model_price_effective_at_must_be_immediate'
      })
    }
  })
})

import { describe, expect, it, vi } from 'vitest'

import { retryComputeResultDelivery } from './compute-result-delivery-retry'

describe('retryComputeResultDelivery', () => {
  it('stops after the first successful retry', async () => {
    const recover = vi.fn().mockResolvedValue(undefined)
    const sleep = vi.fn().mockResolvedValue(undefined)
    const onRetry = vi.fn()
    const onExhausted = vi.fn()

    await expect(
      retryComputeResultDelivery({
        recover,
        onExhausted,
        onRetry,
        retryDelaysMs: [10, 20],
        sleep
      })
    ).resolves.toBe(true)

    expect(recover).toHaveBeenCalledOnce()
    expect(onRetry).not.toHaveBeenCalled()
    expect(onExhausted).not.toHaveBeenCalled()
    expect(sleep).not.toHaveBeenCalled()
  })

  it('uses bounded delays and reports each retryable failure', async () => {
    const first = new Error('database busy')
    const second = new Error('host unavailable')
    const recover = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(first)
      .mockRejectedValueOnce(second)
      .mockResolvedValueOnce(undefined)
    const sleep = vi.fn().mockResolvedValue(undefined)
    const onRetry = vi.fn()

    await expect(
      retryComputeResultDelivery({
        recover,
        onExhausted: vi.fn(),
        onRetry,
        retryDelaysMs: [10, 20, 30],
        sleep
      })
    ).resolves.toBe(true)

    expect(recover).toHaveBeenCalledTimes(3)
    expect(onRetry.mock.calls).toEqual([
      [1, first],
      [2, second]
    ])
    expect(sleep.mock.calls).toEqual([[10], [20]])
  })

  it('reports the final failure once after all retries are exhausted', async () => {
    const lastFailure = new Error('still unavailable')
    const recover = vi.fn<() => Promise<void>>().mockRejectedValue(lastFailure)
    const onExhausted = vi.fn()

    await expect(
      retryComputeResultDelivery({
        recover,
        onExhausted,
        retryDelaysMs: [10, 20],
        sleep: vi.fn().mockResolvedValue(undefined)
      })
    ).resolves.toBe(false)

    expect(recover).toHaveBeenCalledTimes(2)
    expect(onExhausted).toHaveBeenCalledExactlyOnceWith(lastFailure)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'

import { ComputeJobCancellationReaper } from './compute-job-cancellation-owner'

describe('ComputeJobCancellationReaper background retry', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('backs off repeated store failures instead of retrying once per interval', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const failure = new Error('database is busy')
    const claimNext = vi
      .fn()
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(failure)
      .mockResolvedValue(null)
    const reaper = new ComputeJobCancellationReaper(
      { claimNext } as never,
      {} as never,
      {} as never,
      {
        intervalMs: 1_000,
        clock: () => Date.now(),
        tickErrorDelayMs: (failureCount) => failureCount * 1_000
      }
    )

    reaper.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(claimNext).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(999)
    expect(claimNext).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(claimNext).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(1_999)
    expect(claimNext).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(1)
    expect(claimNext).toHaveBeenCalledTimes(3)
    await reaper.stop()
  })
})

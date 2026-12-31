import { afterEach, describe, expect, it, vi } from 'vitest'

import { createDraftPersistScheduler, DRAFT_PERSIST_INTERVAL_MS } from './draft-persist-scheduler'

afterEach(() => {
  vi.useRealTimers()
})

describe('draft persist scheduler', () => {
  it('coalesces rapid edits into one write per interval', () => {
    vi.useFakeTimers()
    const persist = vi.fn()
    const scheduler = createDraftPersistScheduler(persist)

    scheduler.markDirty()
    scheduler.markDirty()
    scheduler.markDirty()
    expect(persist).not.toHaveBeenCalled()
    expect(scheduler.hasPendingWrite()).toBe(true)

    vi.advanceTimersByTime(DRAFT_PERSIST_INTERVAL_MS)
    expect(persist).toHaveBeenCalledOnce()
    expect(scheduler.hasPendingWrite()).toBe(false)
  })

  it('flushes pending edits immediately and cancels the timer', () => {
    vi.useFakeTimers()
    const persist = vi.fn()
    const scheduler = createDraftPersistScheduler(persist)

    scheduler.markDirty()
    scheduler.flush()
    expect(persist).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(DRAFT_PERSIST_INTERVAL_MS)
    expect(persist).toHaveBeenCalledOnce()
  })

  it('drops a pending write when disposed', () => {
    vi.useFakeTimers()
    const persist = vi.fn()
    const scheduler = createDraftPersistScheduler(persist)

    scheduler.markDirty()
    scheduler.dispose()
    vi.advanceTimersByTime(DRAFT_PERSIST_INTERVAL_MS)
    expect(persist).not.toHaveBeenCalled()
  })
})

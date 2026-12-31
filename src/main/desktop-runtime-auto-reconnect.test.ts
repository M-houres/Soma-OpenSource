import { describe, expect, it, vi } from 'vitest'

import type { DesktopRuntimeRecoveryState } from '../shared/desktop-runtime-recovery'
import { createDesktopRuntimeAutoReconnect } from './desktop-runtime-auto-reconnect'

type Timer = Readonly<{ callback: () => void; delayMs: number }>

const disconnected = (): DesktopRuntimeRecoveryState => ({
  phase: 'disconnected',
  epoch: 1,
  closing: false
})
const connected = (): DesktopRuntimeRecoveryState => ({
  phase: 'connected',
  epoch: 2,
  closing: false
})

function harness(
  reconnect: () => Promise<DesktopRuntimeRecoveryState>,
  overrides: Partial<{
    canAttempt: () => boolean
    state: () => DesktopRuntimeRecoveryState
  }> = {}
) {
  let state = disconnected()
  const timers = new Set<Timer>()
  const reconnectMock = vi.fn(reconnect)
  const supervisor = createDesktopRuntimeAutoReconnect({
    state: overrides.state ?? (() => state),
    reconnect: reconnectMock,
    canAttempt: overrides.canAttempt ?? (() => true),
    initialDelayMs: 500,
    maxDelayMs: 30_000,
    setTimer: (callback, delayMs) => {
      const timer = { callback, delayMs }
      timers.add(timer)
      return timer
    },
    clearTimer: (handle) => {
      timers.delete(handle as Timer)
    }
  })
  const nextDelay = (): number | undefined => [...timers][0]?.delayMs
  const fire = async (): Promise<void> => {
    const timer = [...timers][0]
    if (!timer) throw new Error('No timer scheduled')
    timers.delete(timer)
    timer.callback()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }
  return {
    supervisor,
    reconnectMock,
    timers,
    nextDelay,
    fire,
    setState: (next: DesktopRuntimeRecoveryState) => {
      state = next
    }
  }
}

describe('desktop runtime auto reconnect', () => {
  it('retries a disconnected runtime after the initial delay and resets on success', async () => {
    const h = harness(async () => connected())
    h.supervisor.start()
    expect(h.nextDelay()).toBe(500)
    await h.fire()
    expect(h.reconnectMock).toHaveBeenCalledTimes(1)
    h.supervisor.observe(connected())
    expect(h.timers.size).toBe(0)
  })

  it('backs off exponentially and caps the delay', async () => {
    const h = harness(async () => disconnected())
    h.supervisor.start()
    const delays: number[] = []
    for (let index = 0; index < 9; index++) {
      delays.push(h.nextDelay()!)
      await h.fire()
    }
    expect(delays).toEqual([500, 1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000])
    expect(h.reconnectMock).toHaveBeenCalledTimes(9)
  })

  it('stops retrying when the original backend is no longer available', async () => {
    const h = harness(async () => ({ phase: 'unavailable', epoch: 3, closing: false }))
    h.supervisor.start()
    await h.fire()
    expect(h.reconnectMock).toHaveBeenCalledTimes(1)
    expect(h.timers.size).toBe(0)
  })

  it('suspends while closing and resumes when closing is cleared', async () => {
    const h = harness(async () => detached())
    h.supervisor.start()
    await h.fire()
    expect(h.nextDelay()).toBe(1_000)
    h.supervisor.setClosing(true)
    expect(h.timers.size).toBe(0)
    h.supervisor.setClosing(false)
    expect(h.nextDelay()).toBe(1_000)
  })

  it('does not schedule when the host product policy forbids an attempt', () => {
    const h = harness(async () => connected(), { canAttempt: () => false })
    h.supervisor.start()
    expect(h.timers.size).toBe(0)
  })

  it('does not stack timers or start a second reconnect while one is running', async () => {
    let resolveReconnect!: (state: DesktopRuntimeRecoveryState) => void
    const h = harness(
      () =>
        new Promise<DesktopRuntimeRecoveryState>((resolve) => {
          resolveReconnect = resolve
        })
    )
    h.supervisor.start()
    h.supervisor.start()
    expect(h.timers.size).toBe(1)
    const firing = h.fire()
    h.supervisor.start()
    expect(h.timers.size).toBe(0)
    resolveReconnect(connected())
    await firing
    expect(h.reconnectMock).toHaveBeenCalledTimes(1)
  })

  it('stops permanently after application shutdown', () => {
    const h = harness(async () => connected())
    h.supervisor.start()
    h.supervisor.stop()
    h.supervisor.setClosing(false)
    h.supervisor.observe(disconnected())
    expect(h.timers.size).toBe(0)
  })
})

const detached = (): DesktopRuntimeRecoveryState => ({
  phase: 'disconnected',
  epoch: 2,
  closing: false
})

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  NATIVE_SEND_WAIT_GUIDANCE_MS,
  useNativeSendWaitGuidance
} from './native-send-guidance'

describe('useNativeSendWaitGuidance', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-10-22T00:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows guidance only after a pending Session has waited 90 seconds', () => {
    const startedAt = Date.now()
    const { result } = renderHook(() =>
      useNativeSendWaitGuidance({ pendingSession: { sessionId: 'session-1', startedAt } })
    )

    expect(result.current).toBeUndefined()
    act(() => vi.advanceTimersByTime(NATIVE_SEND_WAIT_GUIDANCE_MS - 1))
    expect(result.current).toBeUndefined()
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toEqual({
      source: 'pending-session',
      sessionId: 'session-1',
      startedAt
    })
  })

  it('clears the guidance when the native Session becomes ready', () => {
    const startedAt = Date.now() - NATIVE_SEND_WAIT_GUIDANCE_MS
    const { result, rerender } = renderHook(
      ({ pending }) => useNativeSendWaitGuidance({ pendingSession: pending }),
      {
        initialProps: {
          pending: { sessionId: 'session-1', startedAt } as
            | { sessionId: string; startedAt: number }
            | undefined
        }
      }
    )

    expect(result.current?.sessionId).toBe('session-1')
    rerender({ pending: undefined })
    expect(result.current).toBeUndefined()
  })

  it('tracks an existing Session send preparation from the moment it starts', () => {
    const { result, rerender } = renderHook(
      ({ sessionId }) => useNativeSendWaitGuidance({ sendPreparationSessionId: sessionId }),
      { initialProps: { sessionId: undefined as string | undefined } }
    )

    rerender({ sessionId: 'session-2' })
    expect(result.current).toBeUndefined()
    act(() => vi.advanceTimersByTime(NATIVE_SEND_WAIT_GUIDANCE_MS - 1))
    expect(result.current).toBeUndefined()
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toMatchObject({
      source: 'send-preparation',
      sessionId: 'session-2'
    })

    rerender({ sessionId: undefined })
    expect(result.current).toBeUndefined()
  })

  it('uses the durable preparation timestamp instead of restarting the wait', () => {
    const startedAt = Date.now() - NATIVE_SEND_WAIT_GUIDANCE_MS + 1
    const { result } = renderHook(() =>
      useNativeSendWaitGuidance({
        sendPreparationSessionId: 'session-3',
        sendPreparationStartedAt: startedAt
      })
    )

    expect(result.current).toBeUndefined()
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toMatchObject({
      source: 'send-preparation',
      sessionId: 'session-3',
      startedAt
    })
  })

  it('never exposes the previous Session timer after switching preparation ownership', () => {
    const { result, rerender } = renderHook(
      ({ sessionId }) => useNativeSendWaitGuidance({ sendPreparationSessionId: sessionId }),
      { initialProps: { sessionId: 'session-a' as string | undefined } }
    )

    act(() => vi.advanceTimersByTime(NATIVE_SEND_WAIT_GUIDANCE_MS))
    expect(result.current?.sessionId).toBe('session-a')

    rerender({ sessionId: 'session-b' })
    expect(result.current).toBeUndefined()
    act(() => vi.advanceTimersByTime(NATIVE_SEND_WAIT_GUIDANCE_MS - 1))
    expect(result.current).toBeUndefined()
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toMatchObject({
      source: 'send-preparation',
      sessionId: 'session-b'
    })
  })
})

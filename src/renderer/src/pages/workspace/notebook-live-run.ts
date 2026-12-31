import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { NotebookRunHeartbeatEvent, NotebookRunStreamEvent } from '../../../../shared/notebook'

// Live output is deliberately separate from the persisted Run snapshot. A chunk must not trigger a
// whole-notebook reread: the state store only updates the one cell that owns the Run.

export type NotebookRunLiveState = Readonly<{
  stdout: string
  stderr: string
  stdoutSeq: number
  stderrSeq: number
  lastOutputAt?: number
  heartbeatAt?: number
}>

const LIVE_TAIL_CHARS = 64 * 1024
const MAX_TRACKED_RUNS = 200

const states = new Map<string, NotebookRunLiveState>()
const listeners = new Map<string, Set<() => void>>()
let subscriptionInstalled = false

const notify = (runId: string): void => {
  for (const listener of listeners.get(runId) ?? []) listener()
}

const tail = (value: string): string =>
  value.length > LIVE_TAIL_CHARS ? value.slice(value.length - LIVE_TAIL_CHARS) : value

const update = (
  runId: string,
  project: (current: NotebookRunLiveState) => NotebookRunLiveState
): void => {
  const current = states.get(runId) ?? {
    stdout: '',
    stderr: '',
    stdoutSeq: 0,
    stderrSeq: 0
  }
  const next = project(current)
  if (next === current) return
  states.set(runId, next)
  if (states.size > MAX_TRACKED_RUNS) {
    const oldest = states.keys().next().value
    if (oldest !== undefined && oldest !== runId) states.delete(oldest)
  }
  notify(runId)
}

export const appendNotebookRunOutput = (event: NotebookRunStreamEvent): void => {
  if (!event.text) return
  update(event.runId, (current) => {
    if (event.stream === 'stdout') {
      if (event.seq <= current.stdoutSeq) return current
      return {
        ...current,
        stdout: tail(current.stdout + event.text),
        stdoutSeq: event.seq,
        lastOutputAt: event.at
      }
    }
    if (event.seq <= current.stderrSeq) return current
    return {
      ...current,
      stderr: tail(current.stderr + event.text),
      stderrSeq: event.seq,
      lastOutputAt: event.at
    }
  })
}

export const applyNotebookRunHeartbeat = (event: NotebookRunHeartbeatEvent): void => {
  update(event.runId, (current) =>
    current.heartbeatAt !== undefined && current.heartbeatAt >= event.at
      ? current
      : { ...current, heartbeatAt: event.at }
  )
}

export const clearNotebookRunLiveState = (runId: string): void => {
  if (!states.delete(runId)) return
  notify(runId)
}

// The renderer keeps only current output. Once the durable Run reaches a terminal state the
// NotebookRunOutputs component clears its entry and renders the authoritative record instead.
const installSubscription = (): void => {
  if (subscriptionInstalled) return
  subscriptionInstalled = true
  const api = typeof window === 'undefined' ? undefined : window.api?.notebook
  if (typeof api?.onRunOutput !== 'function') return
  api.onRunOutput(appendNotebookRunOutput)
  api.onRunHeartbeat?.(applyNotebookRunHeartbeat)
}

const subscribe = (runId: string, listener: () => void): (() => void) => {
  const entry = listeners.get(runId) ?? new Set<() => void>()
  entry.add(listener)
  listeners.set(runId, entry)
  return () => {
    entry.delete(listener)
    if (entry.size === 0) listeners.delete(runId)
  }
}

export const useNotebookRunLiveState = (runId: string): NotebookRunLiveState | undefined => {
  useEffect(() => {
    installSubscription()
  }, [])
  const subscribeToRun = useCallback(
    (listener: () => void) => {
      installSubscription()
      return subscribe(runId, listener)
    },
    [runId]
  )
  const snapshot = useCallback(() => states.get(runId), [runId])
  return useSyncExternalStore(subscribeToRun, snapshot, snapshot)
}

// A one-second clock for queued/running cells. The heartbeat itself comes from the backend; this only
// advances the human-readable elapsed time between heartbeats.
export const useNotebookRunClock = (active: boolean): number => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

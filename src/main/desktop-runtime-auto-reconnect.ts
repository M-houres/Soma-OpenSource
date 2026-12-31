import type { DesktopRuntimeRecoveryState } from '../shared/desktop-runtime-recovery'

export type DesktopRuntimeAutoReconnectOptions = Readonly<{
  state(): DesktopRuntimeRecoveryState
  reconnect(): Promise<DesktopRuntimeRecoveryState>
  // The caller owns product policy: startup, update, planned relaunch, and shutdown all suppress
  // automatic attempts. This scheduler only decides when a disconnected Runtime is retried.
  canAttempt(): boolean
  initialDelayMs?: number
  maxDelayMs?: number
  setTimer?: (callback: () => void, delayMs: number) => unknown
  clearTimer?: (handle: unknown) => void
  onAttempt?: (attempt: number, delayMs: number) => void
  onResult?: (state: DesktopRuntimeRecoveryState, attempt: number) => void
}>

export type DesktopRuntimeAutoReconnect = Readonly<{
  // Called after a transport loss. Starts the first backoff step when the state is disconnected.
  start(): void
  // Observes every recovery transition. A connected state resets the backoff; a disconnected state
  // resumes it. Closing states suspend all timers without losing the ability to resume later.
  observe(state: DesktopRuntimeRecoveryState): void
  setClosing(closing: boolean): void
  // Permanent stop for application shutdown. Unlike setClosing(true), it never resumes.
  stop(): void
}>

const DEFAULT_INITIAL_DELAY_MS = 500
const DEFAULT_MAX_DELAY_MS = 30_000
const MAX_BACKOFF_EXPONENT = 16

// A disconnected backend used to leave every renderer poll failing until the user noticed a modal
// and clicked Reconnect. Retrying the same live process is safe: reconnect() proves the pid and
// generation before it exposes the attachment, and it never replays an operation.
export function createDesktopRuntimeAutoReconnect(
  options: DesktopRuntimeAutoReconnectOptions
): DesktopRuntimeAutoReconnect {
  const initialDelayMs = options.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS
  const setTimer = options.setTimer ?? ((callback, delayMs) => setTimeout(callback, delayMs))
  const clearTimer =
    options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>))

  let timer: unknown
  let timerDelayMs: number | undefined
  let attempts = 0
  let running = false
  let closing = false
  let stopped = false

  const clear = (): void => {
    if (timer === undefined) return
    clearTimer(timer)
    timer = undefined
    timerDelayMs = undefined
  }

  const delayForAttempt = (): number =>
    Math.min(maxDelayMs, initialDelayMs * 2 ** Math.min(attempts, MAX_BACKOFF_EXPONENT))

  const schedule = (): void => {
    if (stopped || closing || running || timer !== undefined) return
    if (!options.canAttempt() || options.state().phase !== 'disconnected') return
    const delayMs = delayForAttempt()
    timerDelayMs = delayMs
    timer = setTimer(() => {
      timer = undefined
      const scheduledDelayMs = timerDelayMs ?? delayMs
      timerDelayMs = undefined
      void attempt(scheduledDelayMs)
    }, delayMs)
  }

  const attempt = async (delayMs: number): Promise<void> => {
    if (stopped || closing || running) return
    if (!options.canAttempt() || options.state().phase !== 'disconnected') return
    running = true
    attempts += 1
    options.onAttempt?.(attempts, delayMs)
    let next: DesktopRuntimeRecoveryState
    try {
      next = await options.reconnect()
    } catch {
      next = options.state()
    } finally {
      running = false
    }
    options.onResult?.(next, attempts)
    if (next.phase === 'connected') {
      attempts = 0
      clear()
      return
    }
    // unavailable means the original process is gone (or its identity changed); reconnecting the
    // same attachment cannot succeed. The UI already routes that state to a full restart.
    if (next.phase === 'disconnected') schedule()
  }

  return {
    start: schedule,
    observe: (state) => {
      closing = state.closing
      if (state.phase === 'connected') {
        attempts = 0
        clear()
        return
      }
      if (state.closing || state.phase === 'unavailable') {
        clear()
        return
      }
      schedule()
    },
    setClosing: (next) => {
      closing = next
      if (closing) clear()
      else schedule()
    },
    stop: () => {
      stopped = true
      clear()
    }
  }
}

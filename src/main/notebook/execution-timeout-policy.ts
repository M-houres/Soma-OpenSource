// Resolves the wall-clock deadline for one Python/R Run. The kernel executor arms a timeout only
// when the request carries one, so without a default a wedged cell can hold a session's only kernel
// lane indefinitely: nothing queued behind it can start, and no output ever explains why. The
// defaults below exist to end pathological hangs, not to police legitimate long analyses.
//
// An explicit `timeoutMs` from the caller always wins. Either default can be raised, or disabled
// with 0, through the environment so an installation can fit its own workloads.

export const DEFAULT_FOREGROUND_EXECUTION_TIMEOUT_MS = 6 * 60 * 60 * 1_000
export const DEFAULT_BACKGROUND_EXECUTION_TIMEOUT_MS = 12 * 60 * 60 * 1_000

export const FOREGROUND_EXECUTION_TIMEOUT_ENV = 'OPEN_SCIENCE_EXECUTION_TIMEOUT_MS'
export const BACKGROUND_EXECUTION_TIMEOUT_ENV = 'OPEN_SCIENCE_BACKGROUND_EXECUTION_TIMEOUT_MS'

export type ExecutionTimeoutInput = {
  requestedTimeoutMs?: number
  background: boolean
}

type ReadEnv = (name: string) => string | undefined

// A malformed override must not silently disable the deadline. Ignore it and keep the default.
const readConfiguredMs = (read: ReadEnv, name: string): number | undefined => {
  const raw = read(name)?.trim()
  if (!raw) return undefined
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return undefined
  return value
}

export const resolveExecutionTimeoutMs = (
  input: ExecutionTimeoutInput,
  readEnv: ReadEnv = (name) => process.env[name]
): number | undefined => {
  if (input.requestedTimeoutMs !== undefined) return input.requestedTimeoutMs
  const configured = readConfiguredMs(
    readEnv,
    input.background ? BACKGROUND_EXECUTION_TIMEOUT_ENV : FOREGROUND_EXECUTION_TIMEOUT_ENV
  )
  if (configured !== undefined) return configured > 0 ? configured : undefined
  return input.background
    ? DEFAULT_BACKGROUND_EXECUTION_TIMEOUT_MS
    : DEFAULT_FOREGROUND_EXECUTION_TIMEOUT_MS
}

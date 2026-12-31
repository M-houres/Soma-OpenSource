// Stable, user-facing errors that may cross an IPC boundary.
//
// Raw Error messages are an implementation detail. Electron serializes only `message` for rejected
// invokes, which used to put internal project ids, resource ids and catalog vocabulary in front of
// users. Handlers return this envelope instead so every surface can present reviewed copy while the
// diagnostic log keeps the original failure.

export const SOMA_PUBLIC_ERROR_MARKER = 'soma-public-error-v1' as const
export const SOMA_PUBLIC_IPC_OUTCOME_MARKER = 'soma-public-ipc-outcome-v1' as const

export const PUBLIC_ERROR_CODES = [
  'project-resources-missing',
  'project-resources-mismatch',
  'operation-failed'
] as const

export type PublicErrorCode = (typeof PUBLIC_ERROR_CODES)[number]

export type PublicError = Readonly<{
  marker: typeof SOMA_PUBLIC_ERROR_MARKER
  code: PublicErrorCode
  message: string
  detail?: string
}>

export type PublicIpcOutcome<Result> =
  | Readonly<{
      marker: typeof SOMA_PUBLIC_IPC_OUTCOME_MARKER
      ok: true
      result: Result
    }>
  | Readonly<{
      marker: typeof SOMA_PUBLIC_IPC_OUTCOME_MARKER
      ok: false
      error: PublicError
    }>

export const PROJECT_RESOURCES_MISSING_MESSAGE =
  'This project is missing its resource lock. Update the project resources and try again.'
export const PROJECT_RESOURCES_MISMATCH_MESSAGE =
  "This project's resources no longer match this installation. Update the project resources and try again."
export const OPERATION_FAILED_MESSAGE = 'The operation could not be completed. Please try again.'

const publicErrorCodes = new Set<string>(PUBLIC_ERROR_CODES)

export const publicError = (
  code: PublicErrorCode,
  message: string,
  detail?: string
): PublicError =>
  Object.freeze({
    marker: SOMA_PUBLIC_ERROR_MARKER,
    code,
    message,
    ...(detail?.trim() ? { detail: detail.trim() } : {})
  })

export const isPublicError = (value: unknown): value is PublicError => {
  if (value === null || typeof value !== 'object') return false
  const candidate = value as Partial<PublicError>
  return (
    candidate.marker === SOMA_PUBLIC_ERROR_MARKER &&
    typeof candidate.code === 'string' &&
    publicErrorCodes.has(candidate.code) &&
    typeof candidate.message === 'string' &&
    candidate.message.trim().length > 0 &&
    (candidate.detail === undefined || typeof candidate.detail === 'string')
  )
}

export const publicIpcSuccess = <Result>(result: Result): PublicIpcOutcome<Result> =>
  Object.freeze({ marker: SOMA_PUBLIC_IPC_OUTCOME_MARKER, ok: true, result })

export const publicIpcFailure = (error: PublicError): PublicIpcOutcome<never> =>
  Object.freeze({ marker: SOMA_PUBLIC_IPC_OUTCOME_MARKER, ok: false, error })

export const isPublicIpcOutcome = (value: unknown): value is PublicIpcOutcome<unknown> => {
  if (value === null || typeof value !== 'object') return false
  const candidate = value as Partial<PublicIpcOutcome<unknown>>
  if (candidate.marker !== SOMA_PUBLIC_IPC_OUTCOME_MARKER) return false
  if (candidate.ok === true) return 'result' in candidate
  return candidate.ok === false && isPublicError(candidate.error)
}

// Preload calls this after `ipcRenderer.invoke`. A recognised failure is rethrown as a plain object:
// contextBridge preserves plain data, while custom properties on Error instances are stripped.
export const unwrapPublicIpcOutcome = <Result>(value: unknown): Result => {
  if (!isPublicIpcOutcome(value)) return value as Result
  if (value.ok) return value.result as Result
  throw value.error
}

export const isProjectResourceLockErrorCode = (code: unknown): boolean =>
  code === 'project-resources-missing' || code === 'project-resources-mismatch'

export const isProjectResourceLockMessage = (message: string | null | undefined): boolean =>
  message === PROJECT_RESOURCES_MISSING_MESSAGE || message === PROJECT_RESOURCES_MISMATCH_MESSAGE

export const isKnownPublicErrorMessage = (message: string | null | undefined): boolean =>
  isProjectResourceLockMessage(message) || message === OPERATION_FAILED_MESSAGE

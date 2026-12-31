import {
  isPublicError,
  OPERATION_FAILED_MESSAGE,
  PROJECT_RESOURCES_MISMATCH_MESSAGE,
  PROJECT_RESOURCES_MISSING_MESSAGE
} from '../../../shared/public-error'

export type UserFacingError = Readonly<{
  message: string
  detail?: string
}>

const messageFromUnknown = (error: unknown): string | undefined => {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (error === null || typeof error !== 'object') return undefined
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' && message.trim() ? message : undefined
}

// Messages that carry implementation detail must never become the primary UI copy. They stay in the
// collapsible diagnostic section instead. Keep this list conservative: a validation or provider
// message that a user can act on should still be shown verbatim.
const INTERNAL_MESSAGE_PATTERNS: readonly RegExp[] = [
  /(?:^|[\s'"(])(?:[A-Za-z]:\\|\\\\[^\\\s]+\\)/u,
  /(?:^|[\s'"(])\/(?:Users|home|var|tmp|opt|root|mnt|Volumes|private)\//u,
  /\b(?:ENOENT|EACCES|EPERM|EBUSY|ENOSPC|EIO|EMFILE|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EPIPE|EADDRINUSE)\b/u,
  /\n\s+at\s+\S+:\d+:\d+/u,
  /\bsha256[:.=]/iu,
  /\bresources\.lock\.yaml\b/iu,
  /(?:^|[\\/])\.soma(?:[-\\/]|\b)/iu,
  /\b(?:projectId|sessionId|runId|messageId|branchId|operationId)\b/u
]

const looksLikeInternalMessage = (message: string): boolean =>
  message.length > 500 || INTERNAL_MESSAGE_PATTERNS.some((pattern) => pattern.test(message))

// Rolling upgrades can still deliver the pre-envelope resource-lock wording from an older main
// process. Normalize it in the renderer so users never see project ids, resource ids or versions.
const normalizeLegacyResourceLockMessage = (message: string): string | undefined => {
  if (
    /is pinned to resources that do not match the installed catalog/iu.test(message) ||
    /does not match its declared requirements/iu.test(message)
  ) {
    return PROJECT_RESOURCES_MISMATCH_MESSAGE
  }
  if (
    /has no resources\.lock\.yaml/iu.test(message) ||
    /is missing its authored resources\.lock\.yaml/iu.test(message) ||
    /has no authored resource lock/iu.test(message) ||
    /no resource lock/iu.test(message)
  ) {
    return PROJECT_RESOURCES_MISSING_MESSAGE
  }
  return undefined
}

export const presentUserFacingError = (error: unknown): UserFacingError => {
  if (isPublicError(error))
    return { message: error.message, ...(error.detail ? { detail: error.detail } : {}) }
  const raw = messageFromUnknown(error)?.trim()
  if (!raw) return { message: OPERATION_FAILED_MESSAGE }
  const legacy = normalizeLegacyResourceLockMessage(raw)
  if (legacy) return { message: legacy, ...(raw === legacy ? {} : { detail: raw }) }
  if (looksLikeInternalMessage(raw)) return { message: OPERATION_FAILED_MESSAGE, detail: raw }
  return { message: raw }
}

// Background operations usually have a safe, action-oriented summary of their own. Unknown errors
// are then attached as diagnostics instead of becoming the headline.
export const presentOperationError = (error: unknown, fallbackMessage: string): UserFacingError => {
  if (isPublicError(error))
    return { message: error.message, ...(error.detail ? { detail: error.detail } : {}) }
  const raw = messageFromUnknown(error)?.trim()
  if (!raw) return { message: fallbackMessage }
  const legacy = normalizeLegacyResourceLockMessage(raw)
  if (legacy) return { message: legacy, ...(raw === legacy ? {} : { detail: raw }) }
  if (looksLikeInternalMessage(raw)) return { message: fallbackMessage, detail: raw }
  return { message: raw }
}

export const userFacingErrorMessage = (error: unknown): string =>
  presentUserFacingError(error).message

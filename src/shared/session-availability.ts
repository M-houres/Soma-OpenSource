export const SESSION_UNAVAILABLE_MESSAGE =
  'This Session is no longer available. Refresh the Session list or start a new Session.'

const MISSING_SESSION_MESSAGE_PATTERNS: readonly RegExp[] = [
  /^Cannot (?:use a Session whose Project owner is unavailable|read runtime context for a missing Session|patch runtime context for a missing Session|read active Message Branch for a missing Session|prepare a durable continuation for a missing Session|back up a missing Session for binding repair)\.?$/i,
  /^(?:Delegated Work|Save as skill) Session is unavailable\.?$/i,
  /^(?:ACP )?Session (?:was )?(?:not found|deleted|missing|no longer available)\b/i,
  /^This Session is no longer available\b/i
]

export const isMissingSessionErrorMessage = (message: string | null | undefined): boolean => {
  const value = message?.trim()
  return Boolean(value && MISSING_SESSION_MESSAGE_PATTERNS.some((pattern) => pattern.test(value)))
}

export const isMissingSessionError = (error: unknown): boolean => {
  if (typeof error === 'string') return isMissingSessionErrorMessage(error)
  if (error === null || typeof error !== 'object') return false
  const code = (error as { code?: unknown }).code
  if (code === 'session-unavailable' || code === 'session-missing') return true
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' && isMissingSessionErrorMessage(message)
}

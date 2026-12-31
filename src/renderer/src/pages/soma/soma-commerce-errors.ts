const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export type SomaCommerceTranslate = (key: string, options?: Record<string, unknown>) => string

export const somaCommerceOperationsError = (
  error: unknown,
  t: SomaCommerceTranslate,
  showServerMessage: boolean
): string => {
  const message = errorMessage(error).trim()
  if (!message) return t('The operation did not complete. Try again.')
  if (/\b429\b|too many (?:requests?|attempts)|rate limit/iu.test(message)) {
    return t('Too many requests. Try again shortly.')
  }
  if (/fetch failed|failed to fetch|network|econnrefused|enotfound|timed? out/iu.test(message)) {
    return t('Cannot reach the Soma operations service. Check your connection and try again.')
  }
  if (/\b401\b|unauthori[sz]ed|session expired|expired token/iu.test(message)) {
    return t('Your session has expired. Sign in again.')
  }
  if (/\b403\b|forbidden/iu.test(message)) return t('This account cannot perform that action.')
  if (/route not found/iu.test(message)) {
    return t('This action is not available on the current Soma account service. Try again later.')
  }
  if (/\b5\d\d\b|internal server error|bad gateway|service unavailable/iu.test(message)) {
    return t('The Soma operations service is temporarily unavailable. Try again later.')
  }
  return showServerMessage || !/[\u3400-\u9fff]/u.test(message)
    ? message
    : t('The operation did not complete. Try again.')
}

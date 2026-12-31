const SAFE_UPDATE_ERROR_CODE = /^[A-Za-z0-9_.:-]{1,128}$/u

// Update diagnostics intentionally omit human-readable error text because it can contain local
// paths, URLs, or signed query strings. A bounded vendor/Node error code is enough to distinguish
// stale provider state, integrity failures, file locks, and network failures during support triage.
export const updateErrorDiagnosticFields = (
  error: unknown
): Readonly<{ errorCode?: string }> => {
  if (!error || typeof error !== 'object' || Array.isArray(error)) return {}
  try {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' && SAFE_UPDATE_ERROR_CODE.test(code)
      ? { errorCode: code }
      : {}
  } catch {
    return {}
  }
}

export const updateFailureDiagnosticFields = (
  error: unknown
): Readonly<{ result: 'error'; errorCode?: string }> => ({
  result: 'error',
  ...updateErrorDiagnosticFields(error)
})

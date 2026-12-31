const REDACTED = '[redacted]'

// Diagnostic disclosures may contain the original failure text for support. Keep that text useful
// without echoing local account names, credentials, or tokenized connection strings back to the UI.
const redactCredentialAssignments = (value: string): string =>
  value
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/giu, `$1${REDACTED}`)
    .replace(
      /\b(Authorization\s*:\s*(?:Bearer|Basic)\s+)[^\s,;]+/giu,
      `$1${REDACTED}`
    )
    .replace(
      /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret|token)\b(\s*[:=]\s*)(['"]?)([^\s'";,]{4,})/giu,
      `$1$2$3${REDACTED}`
    )
    .replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|xox[baprs]-[A-Za-z0-9-]{8,}|AKIA[A-Z0-9]{12,}|AIza[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{8,})\b/gu, REDACTED)

const redactConnectionStrings = (value: string): string =>
  value
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)([^@\s/]+)@/giu, `$1${REDACTED}@`)
    .replace(
      /([?&](?:token|access_token|api_key|key|secret|password)=)[^&\s]+/giu,
      `$1${REDACTED}`
    )

const redactHomeDirectories = (value: string): string =>
  value
    .replace(/([A-Za-z]:[\\/]Users[\\/])[^\\/\s"'<>]+/giu, `$1${REDACTED}`)
    .replace(/(\/(?:home|Users)\/)[^/\s"'<>]+/giu, `$1${REDACTED}`)
    .replace(/%USERPROFILE%/giu, REDACTED)

const redactPrivateKeys = (value: string): string =>
  value.replace(
    /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/gu,
    `-----BEGIN PRIVATE KEY-----\\n${REDACTED}\\n-----END PRIVATE KEY-----`
  )

export const redactDiagnosticText = (value: string): string => {
  const text = value.trim()
  if (!text) return ''
  return redactPrivateKeys(
    redactCredentialAssignments(redactConnectionStrings(redactHomeDirectories(text)))
  )
}

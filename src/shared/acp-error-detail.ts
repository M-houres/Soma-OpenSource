const MAX_ACP_ERROR_DETAIL_LENGTH = 600

const GENERIC_INTERNAL_ERROR_PATTERN =
  /^(?:(?:RequestError|ApplicationCommandError|Error):\s*)*Internal error\.?$/i

const objectValue = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const safeRead = (value: unknown, key: string): unknown => {
  const record = objectValue(value)
  if (!record) return undefined
  try {
    return record[key]
  } catch {
    return undefined
  }
}

const safeErrorMessage = (error: unknown): string => {
  const message = error instanceof Error ? safeRead(error, 'message') : safeRead(error, 'message')
  if (typeof message === 'string') return message.trim()
  if (typeof error === 'string') return error.trim()
  return ''
}

const normalizeDetail = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized || GENERIC_INTERNAL_ERROR_PATTERN.test(normalized)) return undefined
  return normalized.length > MAX_ACP_ERROR_DETAIL_LENGTH
    ? `${normalized.slice(0, MAX_ACP_ERROR_DETAIL_LENGTH)}…`
    : normalized
}

// ACP's JSON-RPC SDK turns an uncaught agent error into a bare `Internal error` response and moves
// the useful message into `data.details`. Keep that detail available at IPC and rendering boundaries
// so a provider/network/runtime failure does not collapse into an opaque app bug.
export const extractAcpErrorDetail = (error: unknown): string | undefined => {
  const data = safeRead(error, 'data')
  const direct =
    normalizeDetail(safeRead(data, 'details')) ?? normalizeDetail(safeRead(data, 'message'))
  if (direct) return direct

  const nestedError = safeRead(data, 'error')
  const nestedMessage = normalizeDetail(safeRead(nestedError, 'message'))
  if (nestedMessage) return nestedMessage

  const detailsObject = objectValue(safeRead(data, 'details'))
  return (
    normalizeDetail(safeRead(detailsObject, 'message')) ??
    normalizeDetail(safeRead(detailsObject, 'details'))
  )
}

export const isGenericInternalErrorMessage = (error: unknown): boolean => {
  const message = safeErrorMessage(error)
  return Boolean(message && GENERIC_INTERNAL_ERROR_PATTERN.test(message))
}

export const describeAcpError = (error: unknown): string => {
  const message = safeErrorMessage(error)
  if (!message) return extractAcpErrorDetail(error) ?? ''
  if (!isGenericInternalErrorMessage(error)) return message
  return extractAcpErrorDetail(error) ?? message
}

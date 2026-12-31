import { AppError } from './errors.js'

const retryAfterSeconds = (error: AppError | null | undefined): number => {
  const details = error?.details
  if (!details || typeof details !== 'object' || Array.isArray(details)) return Number.POSITIVE_INFINITY
  const value = (details as Record<string, unknown>).retryAfterSeconds
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : Number.POSITIVE_INFINITY
}

// When one upstream is locally rate-limited but a later failover upstream fails for an unrelated
// reason, the earlier capacity error is the actionable cause: the primary is healthy but its quota
// is temporarily occupied. Keep the soonest retry hint instead of collapsing it into a generic 502.
export const retainModelGatewayRateLimit = (
  current: AppError | undefined,
  candidate: AppError
): AppError =>
  current && retryAfterSeconds(current) <= retryAfterSeconds(candidate) ? current : candidate

export const selectModelGatewayFailure = (
  lastError: AppError | null,
  rateLimitError: AppError | undefined
): AppError | undefined => rateLimitError ?? lastError ?? undefined

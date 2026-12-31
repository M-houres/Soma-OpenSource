import {
  PROJECT_RESOURCES_MISSING_MESSAGE,
  PROJECT_RESOURCES_MISMATCH_MESSAGE,
  publicError,
  type PublicError
} from '../../shared/public-error'

const RESOURCE_LOCK_ERROR_NAMES = new Set([
  'SomaProjectResourceLockUnavailableError',
  'SomaResourceRequirementsUnavailableError',
  'SomaResourceLockRequirementsMismatchError'
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object'

const count = (value: unknown): number => (Array.isArray(value) ? value.length : 0)

const lockDetail = (error: Record<string, unknown>): string => {
  const compatibility = isRecord(error.compatibility) ? error.compatibility : undefined
  if (!compatibility) {
    const missing = count(error.missing)
    return missing > 0 ? `requirements unavailable: ${missing}` : 'resource lock missing'
  }
  const missing = count(compatibility.missing)
  const versionMismatch = count(compatibility.versionMismatch)
  const schemaMismatch = count(compatibility.schemaMismatch)
  return [
    `missing: ${missing}`,
    `version mismatches: ${versionMismatch}`,
    `content/schema mismatches: ${schemaMismatch}`
  ].join('; ')
}

/**
 * Converts only errors with reviewed user-facing semantics. Unknown failures keep their existing
 * rejection path, because replacing arbitrary agent/provider guidance with a generic message would
 * make actionable setup errors impossible to recover from.
 */
export const toPublicIpcError = (error: unknown): PublicError | undefined => {
  if (!isRecord(error)) return undefined
  const name = typeof error.name === 'string' ? error.name : undefined
  if (!name || !RESOURCE_LOCK_ERROR_NAMES.has(name)) return undefined

  const missing = name === 'SomaProjectResourceLockUnavailableError' && !isRecord(error.compatibility)
  return publicError(
    missing ? 'project-resources-missing' : 'project-resources-mismatch',
    missing ? PROJECT_RESOURCES_MISSING_MESSAGE : PROJECT_RESOURCES_MISMATCH_MESSAGE,
    lockDetail(error)
  )
}

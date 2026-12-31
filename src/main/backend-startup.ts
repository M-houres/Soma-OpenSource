import { z } from 'zod'
import { CredentialIdentityError } from './credential-identity/selection'

// Only fixed diagnostic codes cross this private pipe. Never send messages, paths, keys or stacks.
const credentialReasonSchema = z.enum([
  'credential-unavailable',
  'native-secret-operation-failed',
  'node-secret-backend-unavailable',
  'windows-profile-key-unavailable',
  'invalid-ciphertext',
  'unsupported-ciphertext-version',
  'ciphertext-inventory-unavailable',
  'decryption-failed',
  'key-missing-for-existing-ciphertext',
  'credential-access-unavailable',
  'credential-write-failed',
  'read-before-key-created',
  'access-probe-error',
  'access-not-found',
  'access-access-blocked',
  'access-error',
  'access-unsupported',
  'initialization-probe-access-blocked',
  'initialization-probe-error',
  'initialization-probe-unsupported',
  'linux-backend-unavailable-or-changed',
  'linux-credential-unavailable',
  'unsupported-backend'
])
export const backendStartupStatusSchema = z
  .object({
    protocolVersion: z.literal(1),
    attemptId: z.string().uuid(),
    stage: z.enum(['bootstrap', 'credentials', 'storage', 'database', 'runtime', 'endpoint']),
    kind: z.enum(['progress', 'failed', 'ready']),
    code: z.enum(['credential-unavailable', 'startup-failed']).optional(),
    reason: credentialReasonSchema.optional(),
    // Fixed family only; never a message, path, or errno from the failing operation.
    failure: z.enum(['disk-space', 'permission', 'unknown']).optional()
  })
  .strict()
  .superRefine((status, context) => {
    if (
      (status.kind === 'failed') !== (status.code !== undefined) ||
      (status.reason !== undefined && status.code !== 'credential-unavailable') ||
      (status.failure !== undefined && status.code !== 'startup-failed')
    )
      context.addIssue({ code: 'custom', message: 'Invalid startup status fields.' })
  })
export type BackendStartupStatus = z.infer<typeof backendStartupStatusSchema>

export class DesktopBackendStartupError extends Error {
  readonly credentialFailure?: CredentialIdentityError
  readonly failure?: 'disk-space' | 'permission' | 'unknown'
  constructor(
    message: string,
    readonly stage: BackendStartupStatus['stage'],
    readonly canRetry: boolean,
    readonly logs: string,
    status?: BackendStartupStatus
  ) {
    super(message)
    this.name = 'DesktopBackendStartupError'
    this.failure = status?.failure
    if (status?.code === 'credential-unavailable')
      this.credentialFailure = new CredentialIdentityError(
        status.reason ?? 'credential-unavailable'
      )
  }
}

// The reporter is owned by this launch attempt only. Its channel must not keep an otherwise
// finished backend alive, and losing Electron must not terminate the independent Node runtime.
// Capture the launch identity before the reporter removes it from the environment. The backend
// uses the same value to bind a credential inventory handoff without leaking it to descendants.
export let backendStartupAttemptId: string | undefined

export type BackendStartupFailure = 'disk-space' | 'permission' | 'unknown'

// The startup pipe carries only these fixed families. Errno values are read here so the recovery
// dialog can name the one action that helps (free space, fix permissions) instead of exposing a
// stack trace the customer cannot use.
export const classifyBackendStartupFailure = (error: unknown): BackendStartupFailure => {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : ''
  const message = error instanceof Error ? error.message : String(error ?? '')
  if (code === 'ENOSPC' || code === 'EDQUOT' || /\b(?:ENOSPC|no space left|disk full)\b/i.test(message))
    return 'disk-space'
  if (
    code === 'EACCES' ||
    code === 'EPERM' ||
    code === 'EROFS' ||
    /\b(?:EACCES|EPERM|permission denied|access denied|read-only file system)\b/i.test(message)
  )
    return 'permission'
  return 'unknown'
}

export function createBackendStartupReporter(): {
  phase(stage: BackendStartupStatus['stage']): void
  failed(error: unknown, failure?: BackendStartupFailure): void
  ready(): void
} {
  const attemptId = process.env.OPEN_SCIENCE_STARTUP_ATTEMPT
  backendStartupAttemptId = attemptId
  delete process.env.OPEN_SCIENCE_STARTUP_ATTEMPT
  if (attemptId) process.channel?.unref()
  let stage: BackendStartupStatus['stage'] = 'bootstrap'
  const send = (fields: Partial<BackendStartupStatus>): void => {
    if (!attemptId || !process.send || !process.connected) return
    const status = backendStartupStatusSchema.safeParse({
      protocolVersion: 1,
      attemptId,
      stage,
      kind: 'progress',
      ...fields
    })
    if (!status.success) return
    try {
      process.send(status.data, () => {
        /* Closing the parent pipe is not a runtime failure. */
      })
    } catch {
      /* The parent may disappear between connected and send. */
    }
  }
  return {
    phase(next) {
      stage = next
      send({})
    },
    failed(error, failure) {
      const reason =
        error instanceof CredentialIdentityError
          ? credentialReasonSchema.safeParse(error.reason)
          : undefined
      const isCredentialFailure = error instanceof CredentialIdentityError
      send({
        kind: 'failed',
        code: isCredentialFailure ? 'credential-unavailable' : 'startup-failed',
        ...(!isCredentialFailure ? { failure: failure ?? classifyBackendStartupFailure(error) } : {}),
        ...(reason
          ? {
              reason: reason.success
                ? reason.data
                : error instanceof CredentialIdentityError && error.reason.startsWith('linux-')
                  ? 'linux-credential-unavailable'
                  : 'credential-unavailable'
            }
          : {})
      })
    },
    ready() {
      send({ kind: 'ready' })
    }
  }
}

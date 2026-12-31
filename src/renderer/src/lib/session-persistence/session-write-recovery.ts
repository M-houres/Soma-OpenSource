import { parseApplicationCommandError } from '../../../../shared/application-command-contract'
import { isDesktopRuntimeConnectionError } from '../../../../shared/desktop-runtime-recovery'
import {
  isSessionRevisionConflictError,
  isSessionSizeLimitError,
  type PersistedChatSession,
  type SaveSessionManifestRequest,
  type SaveSessionOptions,
  type SessionConflictRebaseField
} from '../../../../shared/session-persistence'

export type SessionSnapshotWriteIntent = Readonly<{
  kind?: 'snapshot'
  base?: PersistedChatSession
  session: PersistedChatSession
  options?: SaveSessionOptions
}>

export type SessionFieldWriteIntent = Readonly<{
  kind: 'fields'
  session: Pick<PersistedChatSession, 'id' | 'projectId' | 'title'>
  baseRevision: number
  changes: Partial<{
    [Field in SessionConflictRebaseField]: Readonly<{
      before: PersistedChatSession[Field]
      after: PersistedChatSession[Field]
    }>
  }>
  options?: SaveSessionOptions
}>

export type SessionWriteIntent = SessionSnapshotWriteIntent | SessionFieldWriteIntent

type RetainedWrite = {
  target: string
  version: number
  retainedAt: number
  state: 'checking' | 'failed'
  reviewRequired: boolean
  commandsNotSubmitted: boolean
  error: unknown
  intent?: SessionWriteIntent
  manifest?: SaveSessionManifestRequest
}

export type RetainedSessionWrite = Readonly<RetainedWrite>

export type SessionWriteIssue = Readonly<{
  target: string
  sessionId?: string
  projectId?: string
  title?: string
  state: 'checking' | 'failed'
  kind: 'connection' | 'size-limit' | 'conflict' | 'storage'
  retrying?: boolean
  canDiscard?: boolean
  reviewRequired?: boolean
}>

export class SessionWriteUnconfirmedError extends Error {
  readonly code = 'session-save-unconfirmed'

  constructor() {
    super('Some conversation changes have not been confirmed as saved.')
    this.name = 'SessionWriteUnconfirmedError'
  }
}

const SEND_CONFIRMATION_TIMEOUT_MS = 30_000

/**
 * Retains failed or ambiguous session writes until their exact intent is confirmed by durable
 * authority, explicitly discarded, or replaced by a verified newer write. Nothing in this class
 * retries a mutation by itself.
 */
export class SessionWriteRecovery {
  private readonly writes = new Map<string, RetainedWrite>()
  private readonly attempts = new Map<string, number>()
  private readonly pending = new Map<Promise<unknown>, string>()
  private readonly listeners = new Set<(confirmed?: RetainedSessionWrite) => void>()
  private version = 0
  private snapshot: readonly SessionWriteIssue[] = []

  constructor(
    private readonly policy: {
      satisfied: (intent: SessionWriteIntent, authority: PersistedChatSession) => boolean
      acknowledge?: (write: RetainedSessionWrite, authority: PersistedChatSession) => void
      merge: (retained: SessionWriteIntent, next: SessionWriteIntent) => SessionWriteIntent
      ignoreError?: (error: unknown) => boolean
    }
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getSnapshot = (): readonly SessionWriteIssue[] => this.snapshot

  private publish(confirmed?: RetainedSessionWrite): void {
    this.snapshot = [...this.writes.values()].map((write) => ({
      target: write.target,
      ...(write.intent
        ? {
            sessionId: write.intent.session.id,
            projectId: write.intent.session.projectId,
            title: write.intent.session.title
          }
        : {}),
      state: write.state,
      canDiscard: write.state === 'failed' && write.intent !== undefined,
      reviewRequired: write.reviewRequired,
      kind: isSessionSizeLimitError(write.error)
        ? 'size-limit'
        : isSessionRevisionConflictError(write.error)
          ? 'conflict'
          : isDesktopRuntimeConnectionError(write.error)
            ? 'connection'
            : 'storage'
    }))
    for (const listener of this.listeners) listener(confirmed)
  }

  has(target: string): boolean {
    return this.writes.has(target)
  }

  get(target: string): Readonly<RetainedWrite> | undefined {
    return this.writes.get(target)
  }

  retainChanges(target: string, intent: () => SessionWriteIntent): void {
    this.retain(target, ++this.version, intent)
  }

  retainManifest(manifest: SaveSessionManifestRequest): void {
    this.retain('manifest', ++this.version, undefined, manifest)
  }

  private retain(
    target: string,
    version: number,
    intent?: () => SessionWriteIntent,
    manifest?: SaveSessionManifestRequest
  ): void {
    const retained = this.writes.get(target)
    if (retained?.intent && intent) {
      this.writes.set(target, {
        ...retained,
        version,
        intent: structuredClone(this.policy.merge(retained.intent, intent()))
      })
    } else if (retained?.manifest && manifest) {
      this.writes.set(target, { ...retained, version, manifest: { ...manifest } })
    } else {
      return
    }
    this.publish()
  }

  fail(
    target: string,
    error: unknown,
    expected: Readonly<RetainedWrite>,
    state?: 'checking' | 'failed'
  ): void {
    if (this.writes.get(target) !== expected) return
    const next: RetainedWrite = {
      ...expected,
      error: error instanceof SessionWriteUnconfirmedError ? expected.error : error,
      state: state ?? (isDesktopRuntimeConnectionError(error) ? 'checking' : 'failed'),
      reviewRequired: true
    }
    this.writes.set(target, next)
    this.publish()
  }

  private begin(
    target: string,
    intent?: () => SessionWriteIntent,
    manifest?: SaveSessionManifestRequest
  ): number {
    const version = ++this.version
    this.attempts.set(target, version)
    this.retain(target, version, intent, manifest)
    return version
  }

  trackSession(
    target: string,
    intent: () => SessionWriteIntent,
    run: () => Promise<PersistedChatSession>
  ): Promise<PersistedChatSession> {
    return this.observe(target, this.track(target, intent, undefined, run))
  }

  trackManifest(request: SaveSessionManifestRequest, run: () => Promise<void>): Promise<void> {
    return this.observe('manifest', this.track('manifest', undefined, request, run))
  }

  private observe<Result>(target: string, operation: Promise<Result>): Promise<Result> {
    this.pending.set(operation, target)
    const settled = (): void => {
      this.pending.delete(operation)
    }
    void operation.then(settled, settled)
    return operation
  }

  async whenIdle(target?: string): Promise<void> {
    for (;;) {
      const pending = [...this.pending].flatMap(([operation, owner]) =>
        target === undefined || owner === target ? [operation] : []
      )
      if (pending.length === 0) return
      await Promise.allSettled(pending)
    }
  }

  private track(
    target: string,
    intent: () => SessionWriteIntent,
    manifest: undefined,
    run: () => Promise<PersistedChatSession>
  ): Promise<PersistedChatSession>
  private track(
    target: string,
    intent: undefined,
    manifest: SaveSessionManifestRequest,
    run: () => Promise<void>
  ): Promise<void>
  private track(
    target: string,
    intent: (() => SessionWriteIntent) | undefined,
    manifest: SaveSessionManifestRequest | undefined,
    run: () => Promise<PersistedChatSession | void>
  ): Promise<PersistedChatSession | void> {
    const version = this.begin(target, intent, manifest)
    return (async () => {
      try {
        const result = await run()
        if (this.attempts.get(target) === version && result) {
          const retained = this.writes.get(target)
          if (
            retained?.version === version &&
            ((retained.intent && this.policy.satisfied(retained.intent, result)) ||
              (manifest && retained.manifest?.lastSessionId === manifest.lastSessionId))
          ) {
            this.clear(target, retained)
          }
        }
        return result
      } catch (error) {
        if (this.attempts.get(target) === version && !this.policy.ignoreError?.(error)) {
          const previous = this.writes.get(target)
          let nextIntent: SessionWriteIntent | undefined
          try {
            nextIntent = intent ? structuredClone(intent()) : undefined
          } catch {
            // Serialization itself may be the failure. Preserve the original error and quit gate.
          }
          const code = parseApplicationCommandError(error)?.code
          const needsConfirmation =
            isDesktopRuntimeConnectionError(error) || code === 'payload-write-unconfirmed'
          const capacityRefusal = code === 'payload-capacity-busy'
          const retained: RetainedWrite = {
            target,
            version: Math.max(version, previous?.version ?? 0),
            retainedAt: previous?.retainedAt ?? performance.now(),
            error,
            state: needsConfirmation ? 'checking' : 'failed',
            commandsNotSubmitted:
              capacityRefusal &&
              (!previous?.intent?.options?.conversationCommands?.length ||
                previous.commandsNotSubmitted),
            reviewRequired:
              capacityRefusal ||
              previous?.reviewRequired === true ||
              needsConfirmation ||
              isSessionRevisionConflictError(error),
            intent:
              previous && previous.version > version
                ? previous.intent
                : previous?.intent && nextIntent
                  ? this.policy.merge(previous.intent, nextIntent)
                  : nextIntent,
            manifest:
              previous && previous.version > version
                ? previous.manifest
                : manifest
                  ? { ...manifest }
                  : undefined
          }
          this.writes.set(target, retained)
          this.publish()
        }
        throw error
      } finally {
        if (this.attempts.get(target) === version) this.attempts.delete(target)
      }
    })()
  }

  confirmAuthority(write: RetainedSessionWrite, authority: PersistedChatSession): void {
    if (this.writes.get(write.target) !== write) return
    this.policy.acknowledge?.(write, authority)
    this.clear(write.target, write)
  }

  waitForConfirmation(write: RetainedSessionWrite, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const abort = (): void => finish(false)
      const changed = (confirmed?: RetainedSessionWrite): void => {
        if (this.get(write.target) !== write || write.state !== 'checking')
          finish(confirmed === write)
      }
      const finish = (confirmed: boolean): void => {
        clearTimeout(timer)
        this.listeners.delete(changed)
        signal?.removeEventListener('abort', abort)
        if (confirmed) resolve()
        else reject(signal?.reason ?? new SessionWriteUnconfirmedError())
      }
      const timer = setTimeout(() => {
        const current = this.writes.get(write.target)
        if (current !== write || current.state !== 'checking') return finish(false)
        current.state = 'failed'
        current.reviewRequired = true
        this.publish()
      }, SEND_CONFIRMATION_TIMEOUT_MS)
      this.listeners.add(changed)
      signal?.addEventListener('abort', abort, { once: true })
      if (signal?.aborted) abort()
      else changed()
    })
  }

  async reconcile(
    load: (intent: SessionWriteIntent) => Promise<PersistedChatSession | undefined>,
    manifest: SaveSessionManifestRequest,
    isCurrent: () => boolean
  ): Promise<void> {
    await Promise.all(
      [...this.writes.values()].map(async (write) => {
        const stale = (): boolean => !isCurrent() || this.writes.get(write.target) !== write
        if (stale()) return
        try {
          const authority = write.intent ? await load(write.intent) : undefined
          if (stale()) return
          if (write.intent && authority && this.policy.satisfied(write.intent, authority)) {
            this.confirmAuthority(write, authority)
            return
          }
          if (write.manifest && write.manifest.lastSessionId === manifest.lastSessionId) {
            this.clear(write.target, write)
            return
          }
        } catch {
          if (stale()) return
        }
        if (stale()) return
        const failed: RetainedWrite = { ...write, state: 'failed', reviewRequired: true }
        this.writes.set(write.target, failed)
        this.publish()
      })
    )
  }

  clear(target: string, expected?: Readonly<RetainedWrite>): void {
    if (expected && this.writes.get(target) !== expected) return
    const write = this.writes.get(target)
    if (write && this.writes.delete(target)) this.publish(write)
  }

  forget(target: string): void {
    this.attempts.delete(target)
    const write = this.writes.get(target)
    if (write && this.writes.delete(target)) this.publish()
  }

  reset(): void {
    this.writes.clear()
    this.attempts.clear()
    this.pending.clear()
    this.publish()
  }

  assertSettled(target?: string): void {
    if (target ? this.writes.has(target) : this.writes.size > 0) {
      throw new SessionWriteUnconfirmedError()
    }
  }
}

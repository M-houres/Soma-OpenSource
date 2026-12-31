import { AppError } from './errors.js'

export interface GatewayLogger {
  info(fields: Record<string, unknown>, message: string): void
  warn(fields: Record<string, unknown>, message: string): void
  error(fields: Record<string, unknown>, message: string): void
}

interface AdmissionWaiter {
  resolve: (release: () => void) => void
  reject: (error: unknown) => void
  userKey: string
  enqueuedAt: number
  timer?: NodeJS.Timeout
  signal?: AbortSignal
  onAbort?: () => void
}

export interface AdmissionSnapshot {
  active: number
  queued: number
  activeUsers: number
  queuedUsers: number
  maxConcurrent: number
  maxQueued: number
  maxActivePerUser: number
  maxQueuedPerUser: number
  queueTimeoutMs: number
  acquired: number
  rejected: number
  userRejected: number
  timedOut: number
  timedOutWaits: number
  totalWaitMs: number
  averageWaitMs: number
  maxWaitMs: number
}

interface RequestAdmissionLimits {
  maxActivePerUser?: number
  maxQueuedPerUser?: number
}

/**
 * Bounds work before a billable reservation is created. The queue is deliberately small and
 * wait-bounded so a traffic spike produces a fast retryable error instead of growing memory or
 * overloading the model provider.
 */
export class RequestAdmission {
  private active = 0
  private readonly waiters: AdmissionWaiter[] = []
  private readonly activeByUser = new Map<string, number>()
  private readonly queuedByUser = new Map<string, number>()
  private readonly maxActivePerUser: number
  private readonly maxQueuedPerUser: number
  private acquired = 0
  private rejected = 0
  private userRejected = 0
  private timedOut = 0
  private timedOutWaits = 0
  private totalWaitMs = 0
  private maxWaitMs = 0

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueued: number,
    private readonly queueTimeoutMs: number,
    private readonly logger?: GatewayLogger,
    limits: RequestAdmissionLimits = {}
  ) {
    this.maxActivePerUser = Math.max(1, limits.maxActivePerUser ?? maxConcurrent)
    this.maxQueuedPerUser = Math.max(0, limits.maxQueuedPerUser ?? maxQueued)
  }

  async acquire(userKeyInput: string, signal?: AbortSignal): Promise<() => void> {
    const userKey = userKeyInput.trim() || 'anonymous'
    if (signal?.aborted) {
      throw new AppError(
        408,
        'client_disconnected',
        'The client disconnected before the call started.'
      )
    }
    if (this.canStart(userKey)) {
      return this.grant(userKey)
    }

    if (this.waiters.length >= this.maxQueued) {
      this.rejected += 1
      this.logger?.warn(
        {
          active: this.active,
          queued: this.waiters.length,
          maxConcurrent: this.maxConcurrent,
          maxQueued: this.maxQueued
        },
        'model gateway admission queue is full'
      )
      throw new AppError(
        503,
        'model_gateway_saturated',
        'The model service is at capacity. Retry shortly.',
        {
          reason: 'queue_full',
          retryAfterSeconds: 1,
          active: this.active,
          queued: this.waiters.length,
          activeForUser: this.activeForUser(userKey),
          queuedForUser: this.queuedForUser(userKey),
          maxConcurrent: this.maxConcurrent,
          maxQueued: this.maxQueued,
          maxActivePerUser: this.maxActivePerUser,
          maxQueuedPerUser: this.maxQueuedPerUser
        }
      )
    }

    if (this.queuedForUser(userKey) >= this.maxQueuedPerUser) {
      this.rejected += 1
      this.userRejected += 1
      throw new AppError(
        429,
        'model_gateway_user_limit',
        'This account has too many model calls in flight or waiting. Retry shortly.',
        {
          reason: 'user_queue_full',
          retryAfterSeconds: 1,
          activeForUser: this.activeForUser(userKey),
          queuedForUser: this.queuedForUser(userKey),
          maxActivePerUser: this.maxActivePerUser,
          maxQueuedPerUser: this.maxQueuedPerUser
        }
      )
    }

    if (this.queueTimeoutMs === 0) {
      this.rejected += 1
      const userAtLimit = this.activeForUser(userKey) >= this.maxActivePerUser
      if (userAtLimit) this.userRejected += 1
      throw new AppError(
        userAtLimit ? 429 : 503,
        userAtLimit ? 'model_gateway_user_limit' : 'model_gateway_saturated',
        userAtLimit
          ? 'This account already has the maximum number of model calls in flight. Retry shortly.'
          : 'The model service is busy. Retry shortly.',
        {
          reason: userAtLimit ? 'user_concurrency_limit' : 'queue_disabled',
          retryAfterSeconds: 1,
          active: this.active,
          queued: this.waiters.length,
          activeForUser: this.activeForUser(userKey),
          queuedForUser: this.queuedForUser(userKey),
          maxConcurrent: this.maxConcurrent,
          maxQueued: this.maxQueued,
          maxActivePerUser: this.maxActivePerUser,
          maxQueuedPerUser: this.maxQueuedPerUser
        }
      )
    }

    const enqueuedAt = Date.now()
    return await new Promise<() => void>((resolve, reject) => {
      const waiter: AdmissionWaiter = { resolve, reject, userKey, enqueuedAt, signal }
      if (signal) {
        waiter.onAbort = () => {
          const index = this.waiters.indexOf(waiter)
          if (index < 0) return
          this.waiters.splice(index, 1)
          this.leaveQueue(userKey)
          if (waiter.timer) clearTimeout(waiter.timer)
          reject(
            new AppError(
              408,
              'client_disconnected',
              'The client disconnected while waiting for capacity.'
            )
          )
        }
        signal.addEventListener('abort', waiter.onAbort, { once: true })
      }
      if (this.queueTimeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          const index = this.waiters.indexOf(waiter)
          if (index < 0) return
          this.waiters.splice(index, 1)
          this.leaveQueue(userKey)
          signal?.removeEventListener('abort', waiter.onAbort!)
          this.timedOut += 1
          this.timedOutWaits += 1
          this.logger?.warn(
            {
              active: this.active,
              queued: this.waiters.length,
              queueTimeoutMs: this.queueTimeoutMs
            },
            'model gateway admission wait timed out'
          )
          reject(
            new AppError(
              503,
              'model_gateway_saturated',
              'The model service is busy. Retry shortly.',
              {
                reason: 'queue_timeout',
                retryAfterSeconds: 1,
                active: this.active,
                queued: this.waiters.length,
                activeForUser: this.activeForUser(userKey),
                queuedForUser: this.queuedForUser(userKey),
                maxConcurrent: this.maxConcurrent,
                maxQueued: this.maxQueued,
                maxActivePerUser: this.maxActivePerUser,
                maxQueuedPerUser: this.maxQueuedPerUser
              }
            )
          )
        }, this.queueTimeoutMs)
        waiter.timer.unref()
      }
      this.waiters.push(waiter)
      this.enterQueue(userKey)
    })
  }

  snapshot(): AdmissionSnapshot {
    return {
      active: this.active,
      queued: this.waiters.length,
      activeUsers: this.activeByUser.size,
      queuedUsers: this.queuedByUser.size,
      maxConcurrent: this.maxConcurrent,
      maxQueued: this.maxQueued,
      maxActivePerUser: this.maxActivePerUser,
      maxQueuedPerUser: this.maxQueuedPerUser,
      queueTimeoutMs: this.queueTimeoutMs,
      acquired: this.acquired,
      rejected: this.rejected,
      userRejected: this.userRejected,
      timedOut: this.timedOut,
      timedOutWaits: this.timedOutWaits,
      totalWaitMs: this.totalWaitMs,
      averageWaitMs: this.acquired === 0 ? 0 : Math.round(this.totalWaitMs / this.acquired),
      maxWaitMs: this.maxWaitMs
    }
  }

  private canStart(userKey: string): boolean {
    return this.active < this.maxConcurrent && this.activeForUser(userKey) < this.maxActivePerUser
  }

  private grant(userKey: string): () => void {
    this.active += 1
    this.acquired += 1
    this.activeByUser.set(userKey, this.activeForUser(userKey) + 1)
    return this.releaseOnce(userKey)
  }

  private releaseOnce(userKey: string): () => void {
    let released = false
    return () => {
      if (released) return
      released = true
      this.active = Math.max(0, this.active - 1)
      const remainingForUser = this.activeForUser(userKey) - 1
      if (remainingForUser <= 0) this.activeByUser.delete(userKey)
      else this.activeByUser.set(userKey, remainingForUser)
      this.drainWaiters()
    }
  }

  private drainWaiters(): void {
    while (this.active < this.maxConcurrent) {
      const index = this.waiters.findIndex(
        (waiter) => this.activeForUser(waiter.userKey) < this.maxActivePerUser
      )
      if (index < 0) return
      const [next] = this.waiters.splice(index, 1)
      if (!next) return
      this.leaveQueue(next.userKey)
      if (next.timer) clearTimeout(next.timer)
      next.signal?.removeEventListener('abort', next.onAbort!)
      const waitMs = Math.max(0, Date.now() - next.enqueuedAt)
      this.totalWaitMs += waitMs
      this.maxWaitMs = Math.max(this.maxWaitMs, waitMs)
      next.resolve(this.grant(next.userKey))
    }
  }

  private activeForUser(userKey: string): number {
    return this.activeByUser.get(userKey) ?? 0
  }

  private queuedForUser(userKey: string): number {
    return this.queuedByUser.get(userKey) ?? 0
  }

  private enterQueue(userKey: string): void {
    this.queuedByUser.set(userKey, this.queuedForUser(userKey) + 1)
  }

  private leaveQueue(userKey: string): void {
    const remaining = this.queuedForUser(userKey) - 1
    if (remaining <= 0) this.queuedByUser.delete(userKey)
    else this.queuedByUser.set(userKey, remaining)
  }
}

export type UpstreamCircuitState = 'closed' | 'open' | 'half_open'

export interface UpstreamRateSnapshot {
  requestsPerMinute: number
  tokensPerMinute: number
  requestsInWindow: number
  tokensInWindow: number
  admitted: number
  waited: number
  rejected: number
  cancelled: number
}

export interface UpstreamRateReservation {
  commit(actualTokens: number): void
  cancel(): void
}

/**
 * TPM admission must reserve output before the provider reports usage, but reserving the request's
 * maximum output forever makes a 1M TPM window look full after a handful of normal turns. This
 * estimator starts at a bounded budget and follows observed output with a short EWMA. The hard
 * reservation is still settled to provider-reported usage, so an underestimate delays only later
 * calls instead of silently exceeding the window.
 */
export class OutputTokenEstimator {
  private readonly values = new Map<string, { average: number; samples: number }>()

  constructor(
    private readonly initialTokens: number,
    private readonly smoothing = 0.2
  ) {
    if (!Number.isFinite(initialTokens) || initialTokens <= 0) {
      throw new Error('initialTokens must be positive.')
    }
    if (!Number.isFinite(smoothing) || smoothing <= 0 || smoothing > 1) {
      throw new Error('smoothing must be in (0, 1].')
    }
  }

  estimate(key: string, requestedMaxTokens: number): number {
    const requested = Math.max(1, Math.ceil(requestedMaxTokens))
    const observed = this.values.get(key)
    const budget = observed ? Math.ceil(observed.average) : Math.ceil(this.initialTokens)
    return Math.max(1, Math.min(requested, budget))
  }

  record(key: string, actualTokens: number): void {
    if (!Number.isFinite(actualTokens) || actualTokens <= 0) return
    const actual = Math.ceil(actualTokens)
    const previous = this.values.get(key)
    const average = previous
      ? previous.average * (1 - this.smoothing) + actual * this.smoothing
      : actual
    this.values.set(key, {
      average,
      samples: (previous?.samples ?? 0) + 1
    })
  }

  snapshot(): Array<{ key: string; averageTokens: number; samples: number }> {
    return [...this.values.entries()].map(([key, value]) => ({
      key,
      averageTokens: Math.round(value.average),
      samples: value.samples
    }))
  }
}

interface RateEntry {
  at: number
  tokens: number
}

const noopRateReservation: UpstreamRateReservation = Object.freeze({
  commit: () => undefined,
  cancel: () => undefined
})

const sleepUntil = (delayMs: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(
        new AppError(
          408,
          'client_disconnected',
          'The client disconnected while waiting for upstream capacity.'
        )
      )
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, delayMs)
    timer.unref()
    const abort = (): void => {
      clearTimeout(timer)
      reject(
        new AppError(
          408,
          'client_disconnected',
          'The client disconnected while waiting for upstream capacity.'
        )
      )
    }
    signal?.addEventListener('abort', abort, { once: true })
  })

/**
 * Keeps requests inside one provider's published RPM/TPM window. The existing RequestAdmission is
 * process-wide and cannot protect a 60 RPM primary when the backup has a different quota. This
 * limiter is intentionally local to one upstream and reserves an upper-bound token cost before the
 * request starts; a successful call trims the reservation to the provider-reported usage.
 */
export class UpstreamRateLimiter {
  private readonly entries: RateEntry[] = []
  private admitted = 0
  private waited = 0
  private rejected = 0
  private cancelled = 0

  constructor(
    readonly name: string,
    private readonly requestsPerMinute: number,
    private readonly tokensPerMinute: number,
    private readonly now: () => number = Date.now,
    private readonly windowMs = 60_000
  ) {}

  get enabled(): boolean {
    return this.requestsPerMinute > 0 || this.tokensPerMinute > 0
  }

  async acquire(
    requestedTokens: number,
    deadline: number,
    signal?: AbortSignal
  ): Promise<UpstreamRateReservation> {
    if (!this.enabled) return noopRateReservation
    const rounded = Math.max(1, Math.ceil(requestedTokens))
    // A request larger than the whole provider window can never become admissible by waiting.
    // Fail it immediately so the gateway can spill over to an upstream without this quota.
    if (this.tokensPerMinute > 0 && rounded > this.tokensPerMinute) {
      this.rejected += 1
      throw new AppError(
        429,
        'model_upstream_rate_limited',
        'The request is too large for the model provider token window.',
        {
          upstream: this.name,
          reason: 'request_exceeds_token_window',
          requestedTokens: rounded,
          retryAfterSeconds: 1,
          ...this.snapshot()
        }
      )
    }
    // Even when TPM enforcement is off, record the estimate so the status snapshot still shows
    // real provider pressure instead of a meaningless request count.
    const cost = rounded

    for (;;) {
      if (signal?.aborted) {
        throw new AppError(
          408,
          'client_disconnected',
          'The client disconnected before the call started.'
        )
      }
      this.prune()
      const waitMs = this.waitMs(cost)
      if (waitMs === 0) {
        this.admitted += 1
        return this.reserve(cost)
      }
      if (this.now() + waitMs > deadline) {
        this.rejected += 1
        throw new AppError(
          429,
          'model_upstream_rate_limited',
          'The model provider is at its configured request limit. Retry shortly.',
          {
            upstream: this.name,
            retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
            ...this.snapshot()
          }
        )
      }
      this.waited += 1
      await sleepUntil(waitMs + 1, signal)
    }
  }

  snapshot(): UpstreamRateSnapshot {
    this.prune()
    return {
      requestsPerMinute: this.requestsPerMinute,
      tokensPerMinute: this.tokensPerMinute,
      requestsInWindow: this.entries.length,
      tokensInWindow: this.entries.reduce((total, entry) => total + entry.tokens, 0),
      admitted: this.admitted,
      waited: this.waited,
      rejected: this.rejected,
      cancelled: this.cancelled
    }
  }

  private reserve(tokens: number): UpstreamRateReservation {
    const entry: RateEntry = { at: this.now(), tokens }
    this.entries.push(entry)
    let settled = false
    return {
      commit: (actualTokens: number): void => {
        if (settled) return
        settled = true
        // Provider-reported usage is authoritative. If it exceeds the upper-bound reservation,
        // count the real amount so the window does not understate provider pressure.
        entry.tokens = Math.max(1, Math.ceil(actualTokens))
      },
      cancel: (): void => {
        if (settled) return
        settled = true
        const index = this.entries.indexOf(entry)
        if (index >= 0) this.entries.splice(index, 1)
        this.cancelled += 1
      }
    }
  }

  private prune(): void {
    const cutoff = this.now() - this.windowMs
    let expired = 0
    while (expired < this.entries.length && this.entries[expired]!.at <= cutoff) expired += 1
    if (expired > 0) this.entries.splice(0, expired)
  }

  private waitMs(tokens: number): number {
    let waitMs = 0
    if (this.requestsPerMinute > 0 && this.entries.length >= this.requestsPerMinute) {
      const oldest = this.entries[0]
      if (oldest) waitMs = Math.max(waitMs, oldest.at + this.windowMs - this.now())
    }
    if (this.tokensPerMinute > 0) {
      const used = this.entries.reduce((total, entry) => total + entry.tokens, 0)
      const deficit = used + tokens - this.tokensPerMinute
      if (deficit > 0) {
        let freed = 0
        for (const entry of this.entries) {
          freed += entry.tokens
          if (freed >= deficit) {
            waitMs = Math.max(waitMs, entry.at + this.windowMs - this.now())
            break
          }
        }
        // A single request larger than the whole window is clamped to the window above. This
        // fallback prevents a malformed cost from turning into a busy loop.
        if (waitMs === 0) waitMs = this.windowMs
      }
    }
    return Math.max(0, waitMs)
  }
}

export interface UpstreamCircuitSnapshot {
  state: UpstreamCircuitState
  available: boolean
  retryAfterSeconds: number
  consecutiveFailures: number
  attempts: number
  successes: number
  failures: number
  // Requests the provider answered with a non-retryable 4xx (rejected request, missing model).
  // They are not availability failures, but they are not successes either: without this counter a
  // burst of instant 4xx rejections was invisible in the ops snapshot (attempts === successes).
  rejections: number
  averageLatencyMs: number | null
  latencySamples: number
  latencyWindowSamples: number
  latencyP50Ms: number | null
  latencyP95Ms: number | null
  latencyP99Ms: number | null
  lastSuccessAt: string | null
  lastFailureAt: string | null
  lastErrorCode: string | null
  lastRejectionAt: string | null
  lastRejectionStatus: number | null
}

const LATENCY_WINDOW_SIZE = 512

function percentile(sorted: readonly number[], fraction: number): number | null {
  if (sorted.length === 0) return null
  const index = Math.max(0, Math.ceil(sorted.length * fraction) - 1)
  return sorted[Math.min(sorted.length - 1, index)] ?? null
}

/** Per-process circuit breaker. It prevents a failed provider from consuming every request slot. */
export class UpstreamCircuit {
  private state: UpstreamCircuitState = 'closed'
  private failures = 0
  private openUntil = 0
  private halfOpenTrial = false
  private attempts = 0
  private successes = 0
  private totalFailures = 0
  private rejections = 0
  private latencyTotal = 0
  private latencySamples = 0
  private readonly recentLatencies: number[] = []
  private lastSuccessAt: string | null = null
  private lastFailureAt: string | null = null
  private lastErrorCode: string | null = null
  private lastRejectionAt: string | null = null
  private lastRejectionStatus: number | null = null

  constructor(
    readonly name: string,
    private readonly failureThreshold: number,
    private readonly cooldownMs: number,
    private readonly now: () => number = Date.now
  ) {}

  claimAttempt(): boolean {
    const now = this.now()
    if (this.state === 'closed') return true
    if (this.state === 'open') {
      if (now < this.openUntil) return false
      this.state = 'half_open'
      this.halfOpenTrial = true
      return true
    }
    if (this.halfOpenTrial) return false
    this.halfOpenTrial = true
    return true
  }

  /** Cheap read-only gate for callers that should not queue on an open circuit. */
  isAvailable(): boolean {
    return this.state !== 'open' || this.now() >= this.openUntil
  }

  recordSuccess(latencyMs: number): void {
    this.attempts += 1
    this.successes += 1
    this.recordLatency(latencyMs)
    this.state = 'closed'
    this.failures = 0
    this.halfOpenTrial = false
    this.openUntil = 0
    this.lastSuccessAt = new Date(this.now()).toISOString()
  }

  /** A non-retryable upstream answer proves the provider is reachable without counting as a success. */
  recordReachable(): void {
    this.state = 'closed'
    this.failures = 0
    this.halfOpenTrial = false
    this.openUntil = 0
  }

  /** Count a provider-side rejection separately from availability failures and successes. */
  recordRejection(status: number, latencyMs: number): void {
    this.attempts += 1
    this.rejections += 1
    this.recordLatency(latencyMs)
    this.lastRejectionAt = new Date(this.now()).toISOString()
    this.lastRejectionStatus = status
    this.recordReachable()
  }

  recordFailure(errorCode: string, latencyMs: number): void {
    this.attempts += 1
    this.failures += 1
    this.totalFailures += 1
    this.recordLatency(latencyMs)
    this.lastFailureAt = new Date(this.now()).toISOString()
    this.lastErrorCode = errorCode
    if (this.state === 'half_open' || this.failures >= this.failureThreshold) {
      this.state = 'open'
      this.openUntil = this.now() + this.cooldownMs
      this.halfOpenTrial = false
    }
  }

  /** A provider-supplied Retry-After is authoritative and should stop traffic immediately. */
  recordBackoff(errorCode: string, latencyMs: number, retryAfterMs: number): void {
    this.attempts += 1
    this.failures += 1
    this.totalFailures += 1
    this.recordLatency(latencyMs)
    this.lastFailureAt = new Date(this.now()).toISOString()
    this.lastErrorCode = errorCode
    this.state = 'open'
    this.openUntil = this.now() + Math.max(0, retryAfterMs)
    this.halfOpenTrial = false
  }

  snapshot(): UpstreamCircuitSnapshot {
    const now = this.now()
    const retryAfterMs = this.state === 'open' ? Math.max(0, this.openUntil - now) : 0
    const sortedLatencies = [...this.recentLatencies].sort((left, right) => left - right)
    return {
      state: this.state,
      available: this.state !== 'open' || retryAfterMs === 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      consecutiveFailures: this.failures,
      attempts: this.attempts,
      successes: this.successes,
      failures: this.totalFailures,
      rejections: this.rejections,
      averageLatencyMs:
        this.latencySamples === 0 ? null : Math.round(this.latencyTotal / this.latencySamples),
      latencySamples: this.latencySamples,
      latencyWindowSamples: this.recentLatencies.length,
      latencyP50Ms: percentile(sortedLatencies, 0.5),
      latencyP95Ms: percentile(sortedLatencies, 0.95),
      latencyP99Ms: percentile(sortedLatencies, 0.99),
      lastSuccessAt: this.lastSuccessAt,
      lastFailureAt: this.lastFailureAt,
      lastErrorCode: this.lastErrorCode,
      lastRejectionAt: this.lastRejectionAt,
      lastRejectionStatus: this.lastRejectionStatus
    }
  }

  private recordLatency(latencyMs: number): void {
    const sample = Math.max(0, latencyMs)
    this.latencyTotal += sample
    this.latencySamples += 1
    this.recentLatencies.push(sample)
    if (this.recentLatencies.length > LATENCY_WINDOW_SIZE) this.recentLatencies.shift()
  }
}

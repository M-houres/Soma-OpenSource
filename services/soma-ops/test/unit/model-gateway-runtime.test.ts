import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../src/lib/errors.js'
import {
  OutputTokenEstimator,
  RequestAdmission,
  UpstreamCircuit,
  UpstreamRateLimiter
} from '../../src/lib/model-gateway-runtime.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('model gateway admission', () => {
  it('queues one waiter behind the active slot and hands capacity over on release', async () => {
    const admission = new RequestAdmission(1, 1, 1_000)
    const first = await admission.acquire('alice')
    const secondPromise = admission.acquire('bob')
    await Promise.resolve()
    expect(admission.snapshot()).toMatchObject({ active: 1, queued: 1 })

    first()
    const second = await secondPromise
    expect(admission.snapshot()).toMatchObject({ active: 1, queued: 0, acquired: 2 })
    second()
    expect(admission.snapshot()).toMatchObject({ active: 0, queued: 0 })
  })

  it('rejects the next request when the bounded queue is full', async () => {
    const admission = new RequestAdmission(1, 0, 1_000)
    const release = await admission.acquire('alice')
    try {
      await admission.acquire('bob')
      throw new Error('Expected saturation')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ statusCode: 503, code: 'model_gateway_saturated' })
    } finally {
      release()
    }
    expect(admission.snapshot()).toMatchObject({ rejected: 1, active: 0 })
  })

  it('times out a waiter without consuming the active slot', async () => {
    vi.useFakeTimers()
    const admission = new RequestAdmission(1, 1, 50)
    const release = await admission.acquire('alice')
    const waiting = admission.acquire('bob')
    vi.advanceTimersByTime(51)
    await expect(waiting).rejects.toMatchObject({
      statusCode: 503,
      code: 'model_gateway_saturated',
      details: { reason: 'queue_timeout' }
    })
    release()
    expect(admission.snapshot()).toMatchObject({ active: 0, timedOutWaits: 1 })
  })

  it('removes an aborted waiter from the queue', async () => {
    const admission = new RequestAdmission(1, 1, 1_000)
    const release = await admission.acquire('alice')
    const controller = new AbortController()
    const waiting = admission.acquire('bob', controller.signal)
    controller.abort()
    await expect(waiting).rejects.toMatchObject({
      statusCode: 408,
      code: 'client_disconnected'
    })
    release()
    expect(admission.snapshot()).toMatchObject({ active: 0, queued: 0 })
  })

  it('reserves capacity per user without blocking other accounts', async () => {
    const admission = new RequestAdmission(2, 4, 1_000, undefined, {
      maxActivePerUser: 1,
      maxQueuedPerUser: 4
    })
    const alice = await admission.acquire('alice')
    const bob = await admission.acquire('bob')
    const aliceSecond = admission.acquire('alice')
    await Promise.resolve()
    expect(admission.snapshot()).toMatchObject({
      active: 2,
      queued: 1,
      activeUsers: 2,
      queuedUsers: 1,
      maxActivePerUser: 1
    })

    alice()
    const aliceSecondRelease = await aliceSecond
    expect(admission.snapshot()).toMatchObject({ active: 2, queued: 0 })
    aliceSecondRelease()
    bob()
    expect(admission.snapshot()).toMatchObject({ active: 0, queued: 0 })
  })

  it('rejects only the account that exhausts its own queue', async () => {
    const admission = new RequestAdmission(1, 4, 1_000, undefined, {
      maxActivePerUser: 1,
      maxQueuedPerUser: 1
    })
    const release = await admission.acquire('alice')
    const queued = admission.acquire('alice')
    await Promise.resolve()
    await expect(admission.acquire('alice')).rejects.toMatchObject({
      statusCode: 429,
      code: 'model_gateway_user_limit',
      details: { reason: 'user_queue_full' }
    })
    release()
    const queuedRelease = await queued
    queuedRelease()
    expect(admission.snapshot()).toMatchObject({ active: 0, queued: 0, userRejected: 1 })
  })

  it('admits a 100-user burst without exceeding the active cap or rejecting anyone', async () => {
    const admission = new RequestAdmission(16, 128, 1_000, undefined, {
      maxActivePerUser: 2,
      maxQueuedPerUser: 2
    })
    let maxActive = 0
    const tasks = Array.from({ length: 100 }, async (_, index) => {
      const release = await admission.acquire(`user-${index}`)
      maxActive = Math.max(maxActive, admission.snapshot().active)
      await new Promise<void>((resolveReady) => setImmediate(resolveReady))
      release()
    })

    await Promise.all(tasks)
    expect(maxActive).toBeLessThanOrEqual(16)
    expect(admission.snapshot()).toMatchObject({
      active: 0,
      queued: 0,
      acquired: 100,
      rejected: 0,
      userRejected: 0,
      maxConcurrent: 16,
      maxQueued: 128
    })
  })
})

describe('model gateway upstream circuit', () => {
  it('opens after the failure threshold and allows one half-open probe after cooldown', () => {
    let now = 1_000
    const circuit = new UpstreamCircuit('primary', 2, 100, () => now)

    expect(circuit.claimAttempt()).toBe(true)
    circuit.recordFailure('http_503', 10)
    expect(circuit.claimAttempt()).toBe(true)
    circuit.recordFailure('http_503', 10)
    expect(circuit.snapshot()).toMatchObject({ state: 'open', available: false })
    expect(circuit.isAvailable()).toBe(false)
    expect(circuit.claimAttempt()).toBe(false)

    now += 101
    expect(circuit.isAvailable()).toBe(true)
    expect(circuit.claimAttempt()).toBe(true)
    expect(circuit.snapshot()).toMatchObject({ state: 'half_open' })
    expect(circuit.claimAttempt()).toBe(false)
    circuit.recordSuccess(5)
    expect(circuit.snapshot()).toMatchObject({
      state: 'closed',
      consecutiveFailures: 0,
      failures: 2,
      successes: 1
    })
  })

  it('keeps a non-retryable reachability result from opening the circuit', () => {
    let now = 1_000
    const circuit = new UpstreamCircuit('primary', 1, 100, () => now)
    circuit.claimAttempt()
    circuit.recordFailure('http_500', 5)
    expect(circuit.snapshot().state).toBe('open')

    now += 101
    circuit.claimAttempt()
    circuit.recordReachable()
    expect(circuit.snapshot().state).toBe('closed')
  })

  it('counts a non-retryable rejection separately from availability failures', () => {
    const circuit = new UpstreamCircuit('primary', 1, 100, () => 1_000)
    circuit.claimAttempt()
    circuit.recordRejection(400, 12)

    expect(circuit.snapshot()).toMatchObject({
      state: 'closed',
      attempts: 1,
      successes: 0,
      failures: 0,
      rejections: 1,
      lastRejectionStatus: 400,
      lastRejectionAt: new Date(1_000).toISOString()
    })
  })

  it('honors Retry-After as an immediate upstream backoff', () => {
    let now = 1_000
    const circuit = new UpstreamCircuit('primary', 10, 100, () => now)
    circuit.claimAttempt()
    circuit.recordBackoff('http_429', 25, 5_000)
    expect(circuit.snapshot()).toMatchObject({
      state: 'open',
      available: false,
      retryAfterSeconds: 5,
      lastErrorCode: 'http_429'
    })
    now += 5_001
    expect(circuit.claimAttempt()).toBe(true)
  })

  it('reports rolling tail latency from a bounded sample window', () => {
    const circuit = new UpstreamCircuit('primary', 100, 100)
    for (let latencyMs = 1; latencyMs <= 100; latencyMs += 1) {
      circuit.claimAttempt()
      circuit.recordSuccess(latencyMs)
    }

    expect(circuit.snapshot()).toMatchObject({
      attempts: 100,
      successes: 100,
      averageLatencyMs: 51,
      latencySamples: 100,
      latencyWindowSamples: 100,
      latencyP50Ms: 50,
      latencyP95Ms: 95,
      latencyP99Ms: 99
    })
  })
})

describe('model gateway upstream rate limiter', () => {
  it('fills the requests-per-minute window and waits for the oldest entry to expire', async () => {
    vi.useFakeTimers()
    let now = 1_000_000
    const limiter = new UpstreamRateLimiter('tencent', 2, 0, () => now)

    const first = await limiter.acquire(10, now + 60_000)
    const second = await limiter.acquire(10, now + 60_000)
    expect(limiter.snapshot()).toMatchObject({
      requestsInWindow: 2,
      tokensInWindow: 20,
      admitted: 2,
      waited: 0
    })

    const pending = limiter.acquire(10, now + 120_000)
    expect(limiter.snapshot()).toMatchObject({ requestsInWindow: 2, waited: 1 })

    now += 60_001
    await vi.advanceTimersByTimeAsync(60_001)
    const third = await pending

    expect(third).toBeDefined()
    expect(limiter.snapshot()).toMatchObject({
      requestsInWindow: 1,
      admitted: 3,
      waited: 1
    })
    first.commit(0)
    second.commit(0)
    third.commit(0)
  })

  it('reserves the upper-bound token cost and trims it to reported usage', async () => {
    const now = 1_000_000
    const limiter = new UpstreamRateLimiter('tencent', 0, 100, () => now)

    const first = await limiter.acquire(60, now + 1_000)
    expect(limiter.snapshot().tokensInWindow).toBe(60)

    first.commit(12)
    expect(limiter.snapshot().tokensInWindow).toBe(12)

    // 12 used + 80 requested fits; no waiting is required.
    const second = await limiter.acquire(80, now + 1_000)
    expect(limiter.snapshot()).toMatchObject({ tokensInWindow: 92, admitted: 2 })
    second.cancel()
    expect(limiter.snapshot().tokensInWindow).toBe(12)
  })

  it('counts provider usage that exceeds the pre-admission reservation', async () => {
    const now = 1_000_000
    const limiter = new UpstreamRateLimiter('tencent', 0, 100, () => now)

    const reservation = await limiter.acquire(10, now + 1_000)
    reservation.commit(75)

    expect(limiter.snapshot().tokensInWindow).toBe(75)
    await expect(limiter.acquire(30, now + 1_000)).rejects.toMatchObject({
      code: 'model_upstream_rate_limited'
    })
  })

  it('rejects with 429 when the wait would exceed the queue deadline', async () => {
    const now = 1_000_000
    const limiter = new UpstreamRateLimiter('tencent', 1, 0, () => now)
    await limiter.acquire(5, now + 1_000)

    await expect(limiter.acquire(5, now + 1_000)).rejects.toMatchObject({
      statusCode: 429,
      code: 'model_upstream_rate_limited',
      details: { upstream: 'tencent', retryAfterSeconds: 60 }
    })
    expect(limiter.snapshot()).toMatchObject({ rejected: 1, requestsInWindow: 1 })
  })

  it('rejects an oversized request immediately instead of waiting for a whole window', async () => {
    const now = 1_000_000
    const limiter = new UpstreamRateLimiter('tencent', 60, 1_000, () => now)

    await expect(limiter.acquire(1_001, now + 600_000)).rejects.toMatchObject({
      statusCode: 429,
      code: 'model_upstream_rate_limited',
      details: {
        upstream: 'tencent',
        reason: 'request_exceeds_token_window',
        requestedTokens: 1_001,
        tokensPerMinute: 1_000,
        retryAfterSeconds: 1
      }
    })
    expect(limiter.snapshot()).toMatchObject({
      requestsInWindow: 0,
      tokensInWindow: 0,
      admitted: 0,
      waited: 0,
      rejected: 1
    })
  })

  it('releases a cancelled reservation so the next caller is admitted immediately', async () => {
    const now = 1_000_000
    const limiter = new UpstreamRateLimiter('tencent', 1, 0, () => now)

    const first = await limiter.acquire(5, now + 1_000)
    first.cancel()

    const second = await limiter.acquire(5, now + 1_000)
    expect(second).toBeDefined()
    expect(limiter.snapshot()).toMatchObject({
      requestsInWindow: 1,
      admitted: 2,
      cancelled: 1
    })
    second.commit(0)
  })

  it('is a no-op when no provider quota is configured', async () => {
    const limiter = new UpstreamRateLimiter('unlimited', 0, 0)
    const reservation = await limiter.acquire(1_000_000, Date.now() + 1_000)
    reservation.commit(1_000_000)
    reservation.cancel()
    expect(limiter.snapshot()).toMatchObject({
      requestsInWindow: 0,
      tokensInWindow: 0,
      admitted: 0
    })
  })
})

describe('model gateway output token estimator', () => {
  it('starts from the configured budget and never exceeds the request cap', () => {
    const estimator = new OutputTokenEstimator(4_096)

    expect(estimator.estimate('tencent:deepseek', 32_000)).toBe(4_096)
    expect(estimator.estimate('tencent:deepseek', 1_024)).toBe(1_024)
  })

  it('follows observed output with bounded EWMA smoothing', () => {
    const estimator = new OutputTokenEstimator(4_096, 0.5)

    estimator.record('tencent:deepseek', 1_000)
    expect(estimator.estimate('tencent:deepseek', 32_000)).toBe(1_000)

    estimator.record('tencent:deepseek', 3_000)
    expect(estimator.estimate('tencent:deepseek', 32_000)).toBe(2_000)

    estimator.record('tencent:deepseek', 1_000)
    expect(estimator.estimate('tencent:deepseek', 32_000)).toBe(1_500)
  })

  it('keeps separate histories for each upstream and model', () => {
    const estimator = new OutputTokenEstimator(4_096, 1)

    estimator.record('tencent:flash', 600)
    estimator.record('tencent:pro', 2_400)

    expect(estimator.estimate('tencent:flash', 32_000)).toBe(600)
    expect(estimator.estimate('tencent:pro', 32_000)).toBe(2_400)
    expect(estimator.estimate('deepseek:flash', 32_000)).toBe(4_096)
  })

  it('ignores invalid observations and reports the learned snapshot', () => {
    const estimator = new OutputTokenEstimator(4_096, 1)

    estimator.record('tencent:flash', 0)
    estimator.record('tencent:flash', -10)
    estimator.record('tencent:flash', Number.NaN)
    estimator.record('tencent:flash', 800)

    expect(estimator.estimate('tencent:flash', 32_000)).toBe(800)
    expect(estimator.snapshot()).toEqual([{ key: 'tencent:flash', averageTokens: 800, samples: 1 }])
  })

  it('rejects invalid estimator configuration', () => {
    expect(() => new OutputTokenEstimator(0)).toThrow('initialTokens')
    expect(() => new OutputTokenEstimator(1_024, 0)).toThrow('smoothing')
    expect(() => new OutputTokenEstimator(1_024, 1.1)).toThrow('smoothing')
  })
})

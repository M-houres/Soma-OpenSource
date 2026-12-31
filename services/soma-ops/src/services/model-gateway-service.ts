import type pg from 'pg'
import type { AppConfig } from '../config.js'
import type { ModelGatewayUpstream } from '../config.js'
import { withTransaction } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'
import { estimateModelInputTokens } from '../lib/model-input-token-estimator.js'
import {
  retainModelGatewayRateLimit,
  selectModelGatewayFailure
} from '../lib/model-gateway-failure.js'
import {
  RequestAdmission,
  OutputTokenEstimator,
  UpstreamCircuit,
  UpstreamRateLimiter,
  type GatewayLogger,
  type UpstreamRateReservation,
  type UpstreamRateSnapshot,
  type UpstreamCircuitSnapshot
} from '../lib/model-gateway-runtime.js'
import { calculateProviderCostMicros, type ProviderCostRates } from '../lib/money.js'
import type { UsageAttribution } from './credit-service.js'
import type { ModelUsageService, ProviderCostInput } from './model-usage-service.js'

// A non-retryable 4xx is the provider rejecting the request itself. Its status, request id and
// message are the only diagnostics that explain why, so they must survive the trip back to the
// client. Keep the body bounded: error payloads are never part of the billing path.
const UPSTREAM_ERROR_BODY_MAX_BYTES = 16 * 1024
const UPSTREAM_ERROR_BODY_TIMEOUT_MS = 5_000
const UPSTREAM_ERROR_MESSAGE_MAX_CHARS = 2_000
const UPSTREAM_ERROR_CODE_PATTERN = /^[A-Za-z0-9_.:-]{1,96}$/u

export type ClassifiedUpstreamRejection = Readonly<{
  status: number
  code: string
  message: string
  upstreamRequestId: string | null
  upstreamErrorCode: string | null
  upstreamMessage: string | null
}>

const upstreamErrorMessageFromPayload = (
  payload: Record<string, unknown> | null
): string | null => {
  if (!payload) return null
  const error = payload.error
  const nested =
    error !== null && typeof error === 'object' && !Array.isArray(error)
      ? (error as Record<string, unknown>).message
      : undefined
  const raw =
    typeof nested === 'string'
      ? nested
      : typeof payload.message === 'string'
        ? payload.message
        : null
  if (raw === null) return null
  const normalized = raw.replace(/\s+/gu, ' ').trim()
  if (!normalized) return null
  return normalized.length > UPSTREAM_ERROR_MESSAGE_MAX_CHARS
    ? `${normalized.slice(0, UPSTREAM_ERROR_MESSAGE_MAX_CHARS)}...`
    : normalized
}

const upstreamErrorCodeFromPayload = (payload: Record<string, unknown> | null): string | null => {
  if (!payload) return null
  const error = payload.error
  const record =
    error !== null && typeof error === 'object' && !Array.isArray(error)
      ? (error as Record<string, unknown>)
      : payload
  for (const candidate of [record.code, record.type]) {
    if (typeof candidate === 'string' && UPSTREAM_ERROR_CODE_PATTERN.test(candidate)) {
      return candidate
    }
  }
  return null
}

// Single source of truth for "the provider refused this exact request". Pure so it can be tested
// without a database or a live upstream.
export const classifyUpstreamRejection = (
  status: number,
  upstreamRequestId: string | null,
  payload: Record<string, unknown> | null
): ClassifiedUpstreamRejection => {
  const upstreamErrorCode = upstreamErrorCodeFromPayload(payload)
  const upstreamMessage = upstreamErrorMessageFromPayload(payload)
  const code =
    status === 413
      ? 'upstream_request_too_large'
      : status === 400 || status === 422
        ? 'upstream_invalid_request'
        : 'upstream_request_rejected'
  const statusLabel = `HTTP status ${status}${upstreamErrorCode === null ? '' : ` (${upstreamErrorCode})`}`
  return {
    status,
    code,
    message:
      upstreamMessage === null
        ? `The upstream model rejected the request with ${statusLabel}.`
        : `The upstream model rejected the request with ${statusLabel}: ${upstreamMessage}`,
    upstreamRequestId,
    upstreamErrorCode,
    upstreamMessage
  }
}

export interface ModelGatewayChatInput {
  userId: string
  callId: string
  attribution: UsageAttribution
  body: {
    model: string
    messages: unknown[]
    max_tokens?: number
    max_completion_tokens?: number
    stream?: boolean
    [key: string]: unknown
  }
  signal?: AbortSignal
}

export interface ModelGatewayChatResult {
  body: unknown
  reservationId: string
  usageId?: string
  chargedPoints?: number
  balanceAfter?: number
  settlementStatus: 'settled' | 'pending'
}

export interface ModelGatewayStreamSink {
  start(headers: Record<string, string>): void
  write(chunk: Uint8Array): boolean
  waitForDrain(timeoutMs: number): Promise<boolean>
  end(): void
  isConnected(): boolean
  onDisconnect(listener: () => void): () => void
}

export interface ModelGatewayStreamResult {
  completed: boolean
  reservationId: string
  usageId?: string
  chargedPoints?: number
  balanceAfter?: number
  settlementStatus?: 'settled' | 'pending'
  reason?: string
}

export interface ModelGatewayProbeResult {
  ok: true
  status: number
  model: string
}

export interface ModelGatewayStatus {
  configured: boolean
  processLocal: true
  admission: ReturnType<RequestAdmission['snapshot']> | null
  upstreams: Array<
    UpstreamCircuitSnapshot & {
      id: string
      routeOrder: number
      maxConcurrentRequests: number
      queueTimeoutMs: number
      rateLimitOutputTokens: number
      rate: UpstreamRateSnapshot
    }
  >
}

interface UpstreamUsage {
  prompt_tokens?: unknown
  completion_tokens?: unknown
  prompt_cache_hit_tokens?: unknown
  prompt_cache_miss_tokens?: unknown
  prompt_tokens_details?: {
    cached_tokens?: unknown
  }
}

function nonNegativeInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new AppError(502, 'upstream_usage_invalid', `The upstream returned an invalid ${field}.`)
  }
  return value
}

function optionalNonNegativeInteger(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null
  return nonNegativeInteger(value, field)
}

function providerCostRatesFromSnapshot(
  snapshot: Record<string, unknown>
): ProviderCostRates | null {
  const value = snapshot.providerCostRates
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const rates = value as Record<string, unknown>
  if (
    rates.inputMicrosPerMillion === undefined ||
    rates.cachedInputMicrosPerMillion === undefined ||
    rates.outputMicrosPerMillion === undefined
  ) {
    return null
  }
  return {
    inputMicrosPerMillion: BigInt(String(rates.inputMicrosPerMillion)),
    cachedInputMicrosPerMillion: BigInt(String(rates.cachedInputMicrosPerMillion)),
    outputMicrosPerMillion: BigInt(String(rates.outputMicrosPerMillion))
  }
}

function isDefinitelyUnsentNetworkError(error: unknown): boolean {
  const candidates: unknown[] = [error]
  if (error && typeof error === 'object' && 'cause' in error) {
    candidates.push((error as { cause?: unknown }).cause)
  }
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue
    const code = (candidate as { code?: unknown }).code
    if (
      code === 'ECONNREFUSED' ||
      code === 'ENOTFOUND' ||
      code === 'EAI_AGAIN' ||
      code === 'EHOSTUNREACH' ||
      code === 'ENETUNREACH' ||
      code === 'UND_ERR_CONNECT_TIMEOUT'
    ) {
      return true
    }
  }
  return false
}

function isBillingUncertain(error: unknown): boolean {
  if (!(error instanceof AppError)) return false
  return (
    Boolean(error.details) &&
    typeof error.details === 'object' &&
    (error.details as Record<string, unknown>).billingUncertain === true
  )
}

function normalizeUpstreamUsage(upstreamUsage: UpstreamUsage): {
  inputTokens: bigint
  cachedInputTokens: bigint
  outputTokens: bigint
} {
  const promptTokens = nonNegativeInteger(upstreamUsage.prompt_tokens, 'prompt_tokens')
  const completionTokens = nonNegativeInteger(upstreamUsage.completion_tokens, 'completion_tokens')
  const cacheHitTokens = optionalNonNegativeInteger(
    upstreamUsage.prompt_cache_hit_tokens,
    'prompt_cache_hit_tokens'
  )
  const cacheMissTokens = optionalNonNegativeInteger(
    upstreamUsage.prompt_cache_miss_tokens,
    'prompt_cache_miss_tokens'
  )
  const detailsCachedTokens = optionalNonNegativeInteger(
    upstreamUsage.prompt_tokens_details?.cached_tokens,
    'prompt_tokens_details.cached_tokens'
  )
  if (
    cacheHitTokens !== null &&
    detailsCachedTokens !== null &&
    cacheHitTokens !== detailsCachedTokens
  ) {
    throw new AppError(
      502,
      'upstream_usage_invalid',
      'The upstream returned conflicting cached-token counts.'
    )
  }
  const cachedInputTokens = cacheHitTokens ?? detailsCachedTokens ?? 0
  if (cachedInputTokens > promptTokens) {
    throw new AppError(
      502,
      'upstream_usage_invalid',
      'The upstream cached-token count exceeds prompt tokens.'
    )
  }
  if (cacheMissTokens !== null && cacheMissTokens !== promptTokens - cachedInputTokens) {
    throw new AppError(
      502,
      'upstream_usage_invalid',
      'The upstream cache-hit and cache-miss counts do not add up to prompt tokens.'
    )
  }
  return {
    inputTokens: BigInt(promptTokens - cachedInputTokens),
    cachedInputTokens: BigInt(cachedInputTokens),
    outputTokens: BigInt(completionTokens)
  }
}

class UpstreamSseUsageCollector {
  private readonly decoder = new TextDecoder()
  private buffer = ''
  usage: UpstreamUsage | null = null
  providerRequestId: string | null = null

  feed(chunk: Uint8Array): void {
    this.buffer += this.decoder.decode(chunk, { stream: true })
    let newline = this.buffer.indexOf('\n')
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline).replace(/\r$/u, '')
      this.buffer = this.buffer.slice(newline + 1)
      this.consumeLine(line)
      newline = this.buffer.indexOf('\n')
    }
  }

  end(): void {
    this.buffer += this.decoder.decode()
    if (this.buffer.trim()) this.consumeLine(this.buffer.replace(/\r$/u, ''))
    this.buffer = ''
  }

  private consumeLine(line: string): void {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data || data === '[DONE]') return
    let event: Record<string, unknown>
    try {
      const parsed = JSON.parse(data) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
      event = parsed as Record<string, unknown>
    } catch {
      return
    }
    if (typeof event.id === 'string' && event.id.length > 0) this.providerRequestId = event.id
    if (event.usage && typeof event.usage === 'object' && !Array.isArray(event.usage)) {
      this.usage = event.usage as UpstreamUsage
    }
  }
}

class GatewayCallIdSseRewriter {
  private readonly decoder = new TextDecoder()
  private readonly encoder = new TextEncoder()
  private buffer = ''

  constructor(private readonly callId: string) {}

  feed(chunk: Uint8Array): Uint8Array[] {
    this.buffer += this.decoder.decode(chunk, { stream: true })
    const lines: string[] = []
    let newline = this.buffer.indexOf('\n')
    while (newline >= 0) {
      lines.push(this.rewriteLine(this.buffer.slice(0, newline + 1)))
      this.buffer = this.buffer.slice(newline + 1)
      newline = this.buffer.indexOf('\n')
    }
    return lines.length === 0 ? [] : [this.encoder.encode(lines.join(''))]
  }

  end(): Uint8Array[] {
    this.buffer += this.decoder.decode()
    const tail = this.buffer ? this.rewriteLine(this.buffer) : ''
    this.buffer = ''
    return tail ? [this.encoder.encode(tail)] : []
  }

  private rewriteLine(line: string): string {
    const ending = line.endsWith('\r\n') ? '\r\n' : line.endsWith('\n') ? '\n' : ''
    const content = ending ? line.slice(0, -ending.length) : line
    if (!content.startsWith('data:')) return line
    const data = content.slice(5).trim()
    if (!data || data === '[DONE]') return line
    let event: Record<string, unknown>
    try {
      const parsed = JSON.parse(data) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return line
      event = parsed as Record<string, unknown>
    } catch {
      return line
    }
    if (typeof event.id !== 'string') return line
    return `data: ${JSON.stringify({ ...event, id: this.callId })}${ending}`
  }
}

export class ModelGatewayService {
  private readonly admission: RequestAdmission | null
  private readonly circuits: UpstreamCircuit[]
  private readonly rateLimiters: UpstreamRateLimiter[]
  private readonly outputTokenEstimators: OutputTokenEstimator[]

  constructor(
    private readonly pool: pg.Pool,
    private readonly config: AppConfig,
    private readonly modelUsageService: ModelUsageService,
    private readonly logger?: GatewayLogger
  ) {
    const gateway = config.modelGateway
    this.admission = gateway
      ? new RequestAdmission(
          gateway.maxConcurrentRequests,
          gateway.maxQueuedRequests,
          gateway.queueTimeoutMs,
          logger,
          {
            maxActivePerUser: gateway.maxConcurrentRequestsPerUser,
            maxQueuedPerUser: gateway.maxQueuedRequestsPerUser
          }
        )
      : null
    this.circuits = (gateway?.upstreams ?? []).map(
      (upstream) =>
        new UpstreamCircuit(
          upstream.name,
          gateway!.circuitFailureThreshold,
          gateway!.circuitCooldownMs
        )
    )
    this.rateLimiters = (gateway?.upstreams ?? []).map(
      (upstream) =>
        new UpstreamRateLimiter(upstream.name, upstream.requestsPerMinute, upstream.tokensPerMinute)
    )
    this.outputTokenEstimators = (gateway?.upstreams ?? []).map(
      (upstream) => new OutputTokenEstimator(upstream.rateLimitOutputTokens ?? 4_096)
    )
  }

  status(): ModelGatewayStatus {
    const gateway = this.config.modelGateway
    if (!gateway || !this.admission) {
      return { configured: false, processLocal: true, admission: null, upstreams: [] }
    }
    return {
      configured: true,
      processLocal: true,
      admission: this.admission.snapshot(),
      upstreams: this.circuits.map((circuit, index) => ({
        id: this.upstreamId(index),
        routeOrder: index + 1,
        maxConcurrentRequests: gateway.upstreams[index]?.maxConcurrentRequests ?? 0,
        queueTimeoutMs: gateway.upstreams[index]?.queueTimeoutMs ?? 0,
        rateLimitOutputTokens: gateway.upstreams[index]?.rateLimitOutputTokens ?? 4_096,
        rate: this.rateLimiters[index]!.snapshot(),
        ...circuit.snapshot()
      }))
    }
  }

  // Connection checks are control-plane operations: they must prove the signed-in gateway path and
  // active model without creating a billable reservation. Keep the probe fixed and tiny so the
  // endpoint cannot be repurposed as a free-form completion route.
  async probeModel(
    input: { model: string },
    userId: string,
    signal?: AbortSignal
  ): Promise<ModelGatewayProbeResult> {
    const gateway = this.config.modelGateway
    if (!gateway || !this.admission) {
      throw new AppError(
        503,
        'model_gateway_not_configured',
        'The Soma model gateway is not configured.'
      )
    }
    const release = await this.admission.acquire(userId, signal)
    try {
      return await this.probeModelGuarded(input, gateway)
    } finally {
      release()
    }
  }

  private async probeModelGuarded(
    input: { model: string },
    gateway: NonNullable<AppConfig['modelGateway']>
  ): Promise<ModelGatewayProbeResult> {
    const model = input.model.trim()
    const available = await this.pool.query<{ available: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM model_prices
         WHERE model_key = $1 AND is_active = true AND effective_at <= now()
       ) AS available`,
      [model]
    )
    if (!available.rows[0]?.available) {
      throw new AppError(404, 'model_not_found', 'The requested model is not available.')
    }

    const deadline = Date.now() + Math.min(gateway.maxDurationMs, 30_000)
    let lastError: AppError | null = null
    for (const [index, upstream] of gateway.upstreams.entries()) {
      if (!this.circuits[index]!.isAvailable()) continue
      let rateReservation: UpstreamRateReservation
      try {
        rateReservation = await this.rateLimiters[index]!.acquire(2, deadline)
      } catch (error) {
        if (error instanceof AppError && error.code === 'model_upstream_rate_limited') {
          lastError = error
          continue
        }
        throw error
      }
      const circuit = this.circuits[index]!
      if (!circuit.claimAttempt()) {
        rateReservation.cancel()
        continue
      }
      const controller = new AbortController()
      const responseTimeoutMs = Math.max(
        1,
        Math.min(upstream.responseTimeoutMs, deadline - Date.now())
      )
      let headerTimedOut = false
      const timeout = setTimeout(() => {
        headerTimedOut = true
        controller.abort()
      }, responseTimeoutMs)
      const startedAt = Date.now()
      try {
        const response = await fetch(upstream.baseUrl + '/chat/completions', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${upstream.apiKey}`
          },
          body: JSON.stringify({
            model: this.upstreamModel(upstream, model),
            messages: [{ role: 'user', content: 'ping' }],
            max_tokens: 1,
            stream: false
          }),
          signal: controller.signal
        })
        const latencyMs = Date.now() - startedAt
        if (response.status === 404) {
          await response.body?.cancel().catch(() => undefined)
          circuit.recordRejection(404, latencyMs)
          throw new AppError(404, 'model_not_found', 'The upstream model was not found.')
        }
        if (!response.ok && this.isRetryableStatus(response.status)) {
          await response.body?.cancel().catch(() => undefined)
          rateReservation.commit(0)
          this.recordCircuitFailure(index, circuit, `http_${response.status}`, latencyMs, {
            operation: 'probe',
            model
          })
          lastError = new AppError(
            502,
            'upstream_probe_failed',
            'The upstream model probe failed.',
            {
              upstreamStatus: response.status
            }
          )
          continue
        }
        if (!response.ok) {
          rateReservation.commit(0)
          const rejection = await this.describeUpstreamRejection(response, {
            upstream: upstream.name,
            operation: 'probe',
            model
          })
          circuit.recordRejection(response.status, latencyMs)
          throw rejection
        }
        await response.body?.cancel().catch(() => undefined)
        rateReservation.commit(2)
        circuit.recordSuccess(latencyMs)
        return { ok: true, status: response.status, model }
      } catch (error) {
        if (error instanceof AppError) {
          // Already settled by the status-specific branch above when one matched.
          rateReservation.commit(0)
          throw error
        }
        const latencyMs = Date.now() - startedAt
        const code =
          error instanceof Error && error.name === 'AbortError'
            ? headerTimedOut
              ? 'upstream_response_timeout'
              : 'upstream_timeout'
            : 'upstream_unreachable'
        // A timed-out probe may have reached the provider; an immediately refused connection
        // certainly did not. Keep the window honest without charging for a dead socket.
        if (code === 'upstream_unreachable') rateReservation.cancel()
        else rateReservation.commit(2)
        this.recordCircuitFailure(index, circuit, code, latencyMs, { operation: 'probe', model })
        lastError = new AppError(
          error instanceof Error && error.name === 'AbortError' ? 504 : 502,
          error instanceof Error && error.name === 'AbortError'
            ? 'upstream_timeout'
            : 'upstream_unreachable',
          error instanceof Error && error.name === 'AbortError'
            ? 'The upstream model probe timed out.'
            : 'The upstream model service could not be reached.'
        )
      } finally {
        clearTimeout(timeout)
      }
    }
    if (lastError) throw lastError
    throw new AppError(
      503,
      'model_upstream_unavailable',
      'No model upstream is currently available.',
      {
        retryAfterSeconds: this.soonestRetryAfterSeconds()
      }
    )
  }

  async chatCompletion(input: ModelGatewayChatInput): Promise<ModelGatewayChatResult> {
    const gateway = this.config.modelGateway
    if (!gateway || !this.admission) {
      throw new AppError(
        503,
        'model_gateway_not_configured',
        'The Soma model gateway is not configured.'
      )
    }
    const release = await this.admission.acquire(input.userId, input.signal)
    try {
      return await this.chatCompletionGuarded(input, gateway)
    } finally {
      release()
    }
  }

  private async chatCompletionGuarded(
    input: ModelGatewayChatInput,
    gateway: NonNullable<AppConfig['modelGateway']>
  ): Promise<ModelGatewayChatResult> {
    const requestedMaxOutput =
      input.body.max_completion_tokens ?? input.body.max_tokens ?? gateway.defaultMaxOutputTokens
    if (!Number.isSafeInteger(requestedMaxOutput) || requestedMaxOutput < 1) {
      throw new AppError(400, 'invalid_max_output_tokens', 'max_tokens must be a positive integer.')
    }
    if (requestedMaxOutput > gateway.maxOutputTokens) {
      throw new AppError(
        400,
        'output_token_limit_exceeded',
        'The requested output limit exceeds the gateway cap.',
        {
          maxOutputTokens: gateway.maxOutputTokens
        }
      )
    }

    const maxInputTokens = estimateModelInputTokens(input.body)
    const fallbackRateTokenCost = Number(maxInputTokens) + requestedMaxOutput
    const reservationKey = `call:${input.callId}`
    await this.modelUsageService.expireTrialCreditForReservation(input.userId)

    const reservation = await withTransaction(this.pool, async (client) => {
      const reserved = await this.modelUsageService.reserveWithClient(client, {
        userId: input.userId,
        modelKey: input.body.model,
        maxInputTokens,
        maxCachedInputTokens: maxInputTokens,
        maxOutputTokens: BigInt(requestedMaxOutput),
        idempotencyKey: reservationKey,
        ttlSeconds: Math.max(30, Math.ceil(gateway.maxDurationMs / 1000) + 30),
        metadata: { gatewayCallId: input.callId },
        projectId: input.attribution.projectId ?? null,
        sessionId: input.attribution.sessionId ?? null,
        caseId: input.attribution.caseId ?? null,
        callId: input.callId,
        frameworkId: input.attribution.frameworkId ?? null
      })
      if (reserved.status !== 'reserved') {
        throw new AppError(409, 'call_already_started', 'This call identifier was already used.')
      }
      return this.modelUsageService.claimWithClient(client, {
        userId: input.userId,
        reservationId: reserved.reservationId
      })
    })

    const upstreamBody: Record<string, unknown> = {
      ...input.body,
      stream: false,
      max_tokens: requestedMaxOutput
    }
    delete upstreamBody.max_completion_tokens
    let upstreamResult: {
      responseBody: Record<string, unknown>
      upstream: ModelGatewayUpstream
      upstreamIndex: number
      rateTokenCost: number
      rateReservation: UpstreamRateReservation
    }
    try {
      upstreamResult = await this.callNonStreamingUpstream(
        gateway,
        input.body.model,
        upstreamBody,
        input.callId,
        Number(maxInputTokens),
        requestedMaxOutput,
        input.signal,
        input.attribution
      )
    } catch (error) {
      if (isBillingUncertain(error)) {
        await this.markPendingBestEffort(
          input.userId,
          reservation.reservationId,
          null,
          null,
          this.releaseReason(error, 'upstream_billing_uncertain')
        )
      } else {
        await this.releaseBestEffort(
          input.userId,
          reservation.reservationId,
          this.releaseReason(error, 'upstream_error')
        )
      }
      throw error
    }
    const { responseBody, upstream, upstreamIndex, rateReservation } = upstreamResult

    const upstreamUsage = responseBody.usage as UpstreamUsage | undefined
    if (!upstreamUsage) {
      rateReservation.commit(fallbackRateTokenCost)
      await this.markPendingBestEffort(
        input.userId,
        reservation.reservationId,
        null,
        null,
        'upstream_usage_missing'
      )
      throw new AppError(
        502,
        'upstream_usage_missing',
        'The upstream did not return billable token usage.'
      )
    }

    let usageCounts: ReturnType<typeof normalizeUpstreamUsage>
    try {
      usageCounts = normalizeUpstreamUsage(upstreamUsage)
    } catch (error) {
      rateReservation.commit(fallbackRateTokenCost)
      await this.markPendingBestEffort(
        input.userId,
        reservation.reservationId,
        null,
        null,
        'upstream_usage_invalid'
      )
      throw error
    }
    const providerRequestId =
      typeof responseBody.id === 'string' && responseBody.id.length > 0 ? responseBody.id : null
    const { inputTokens, cachedInputTokens: cachedTokens, outputTokens } = usageCounts
    this.outputTokenEstimators[upstreamIndex]?.record(
      this.outputEstimateKey(upstream, input.body.model),
      Number(outputTokens)
    )
    rateReservation.commit(Number(inputTokens + cachedTokens + outputTokens))
    const providerCostRates =
      upstream.providerCostRates ?? providerCostRatesFromSnapshot(reservation.priceSnapshot)
    const providerCost = providerCostRates
      ? {
          provider: upstream.name,
          providerEventId: providerRequestId,
          costMicros: calculateProviderCostMicros(providerCostRates, {
            inputTokens,
            cachedInputTokens: cachedTokens,
            outputTokens
          }),
          currency: 'CNY' as const,
          occurredAt: null
        }
      : null

    await this.markPendingBestEffort(
      input.userId,
      reservation.reservationId,
      {
        inputTokens,
        cachedInputTokens: cachedTokens,
        outputTokens
      },
      providerRequestId,
      'settlement_pending',
      providerCost
    )

    let settlement: Awaited<ReturnType<ModelUsageService['settleWithClient']>> | null = null
    try {
      settlement = await withTransaction(this.pool, (client) =>
        this.modelUsageService.settleWithClient(client, {
          userId: input.userId,
          reservationId: reservation.reservationId,
          inputTokens,
          cachedInputTokens: cachedTokens,
          outputTokens,
          providerRequestId,
          providerCost,
          idempotencyKey: `settle:${input.callId}`
        })
      )
    } catch (error) {
      this.logger?.error(
        {
          reservationId: reservation.reservationId,
          callId: input.callId,
          err: error
        },
        'model call completed but settlement remains pending'
      )
    }

    return {
      body: { ...responseBody, id: input.callId },
      reservationId: reservation.reservationId,
      usageId: settlement?.usage.usageId,
      chargedPoints: settlement?.usage.chargedPoints,
      balanceAfter: settlement?.usage.balanceAfter,
      settlementStatus: settlement ? 'settled' : 'pending'
    }
  }

  async streamChatCompletion(
    input: ModelGatewayChatInput,
    sink: ModelGatewayStreamSink
  ): Promise<ModelGatewayStreamResult> {
    const gateway = this.config.modelGateway
    if (!gateway || !this.admission) {
      throw new AppError(
        503,
        'model_gateway_not_configured',
        'The Soma model gateway is not configured.'
      )
    }
    const release = await this.admission.acquire(input.userId, input.signal)
    try {
      return await this.streamChatCompletionGuarded(input, sink, gateway)
    } finally {
      release()
    }
  }

  private async streamChatCompletionGuarded(
    input: ModelGatewayChatInput,
    sink: ModelGatewayStreamSink,
    gateway: NonNullable<AppConfig['modelGateway']>
  ): Promise<ModelGatewayStreamResult> {
    const requestedMaxOutput =
      input.body.max_completion_tokens ?? input.body.max_tokens ?? gateway.defaultMaxOutputTokens
    if (!Number.isSafeInteger(requestedMaxOutput) || requestedMaxOutput < 1) {
      throw new AppError(400, 'invalid_max_output_tokens', 'max_tokens must be a positive integer.')
    }
    if (requestedMaxOutput > gateway.maxOutputTokens) {
      throw new AppError(
        400,
        'output_token_limit_exceeded',
        'The requested output limit exceeds the gateway cap.',
        { maxOutputTokens: gateway.maxOutputTokens }
      )
    }

    const maxInputTokens = estimateModelInputTokens(input.body)
    const estimatedInputTokens = Number(maxInputTokens)
    const reservationKey = `call:${input.callId}`
    await this.modelUsageService.expireTrialCreditForReservation(input.userId)
    const reservation = await withTransaction(this.pool, async (client) => {
      const reserved = await this.modelUsageService.reserveWithClient(client, {
        userId: input.userId,
        modelKey: input.body.model,
        maxInputTokens,
        maxCachedInputTokens: maxInputTokens,
        maxOutputTokens: BigInt(requestedMaxOutput),
        idempotencyKey: reservationKey,
        ttlSeconds: Math.max(30, Math.ceil(gateway.maxDurationMs / 1000) + 30),
        metadata: { gatewayCallId: input.callId, streaming: true },
        projectId: input.attribution.projectId ?? null,
        sessionId: input.attribution.sessionId ?? null,
        caseId: input.attribution.caseId ?? null,
        callId: input.callId,
        frameworkId: input.attribution.frameworkId ?? null
      })
      if (reserved.status !== 'reserved') {
        throw new AppError(409, 'call_already_started', 'This call identifier was already used.')
      }
      return this.modelUsageService.claimWithClient(client, {
        userId: input.userId,
        reservationId: reserved.reservationId
      })
    })

    const existingStreamOptions =
      input.body.stream_options &&
      typeof input.body.stream_options === 'object' &&
      !Array.isArray(input.body.stream_options)
        ? (input.body.stream_options as Record<string, unknown>)
        : {}
    const upstreamBody: Record<string, unknown> = {
      ...input.body,
      stream: true,
      stream_options: { ...existingStreamOptions, include_usage: true },
      max_tokens: requestedMaxOutput
    }
    delete upstreamBody.max_completion_tokens

    const deadline = Date.now() + gateway.maxDurationMs
    let activeController: AbortController | null = null
    let abortReason:
      | 'client_disconnected'
      | 'client_backpressure_timeout'
      | 'upstream_idle_timeout'
      | 'upstream_duration_limit'
      | null = null
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    const abortUpstream = (
      reason:
        | 'client_disconnected'
        | 'client_backpressure_timeout'
        | 'upstream_idle_timeout'
        | 'upstream_duration_limit'
    ): void => {
      if (abortReason) return
      abortReason = reason
      activeController?.abort()
    }
    const abortOnClient = (): void => abortUpstream('client_disconnected')
    if (input.signal?.aborted) abortUpstream('client_disconnected')
    else input.signal?.addEventListener('abort', abortOnClient, { once: true })
    const resetIdleTimer = (): void => {
      if (idleTimer) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => abortUpstream('upstream_idle_timeout'), gateway.idleTimeoutMs)
      idleTimer.unref()
    }
    const durationTimer = setTimeout(
      () => abortUpstream('upstream_duration_limit'),
      gateway.maxDurationMs
    )
    durationTimer.unref()
    let disconnectCleanup: (() => void) | undefined
    let streamStarted = false
    let selectedCircuit: UpstreamCircuit | null = null
    let selectedCircuitIndex = -1
    let selectedStartedAt = 0
    let selectedRateTokenCost = 0
    let selectedRateReservation: UpstreamRateReservation | null = null
    try {
      let upstreamResponse: Response | null = null
      let selectedUpstream: ModelGatewayUpstream | null = null
      let selectedRouteOrder = 0
      let lastError: AppError | null = null
      let rateLimitError: AppError | undefined
      for (const [index, upstream] of gateway.upstreams.entries()) {
        if (abortReason || Date.now() >= deadline) break
        if (!this.circuits[index]!.isAvailable()) continue
        const rateTokenCost =
          estimatedInputTokens +
          this.outputTokenEstimators[index]!.estimate(
            this.outputEstimateKey(upstream, input.body.model),
            requestedMaxOutput
          )
        let rateReservation: UpstreamRateReservation
        try {
          rateReservation = await this.rateLimiters[index]!.acquire(
            rateTokenCost,
            Math.min(deadline, Date.now() + upstream.queueTimeoutMs),
            input.signal
          )
        } catch (error) {
          if (error instanceof AppError && error.code === 'model_upstream_rate_limited') {
            lastError = error
            rateLimitError = retainModelGatewayRateLimit(rateLimitError, error)
            continue
          }
          throw error
        }
        const circuit = this.circuits[index]!
        if (!circuit.claimAttempt()) {
          rateReservation.cancel()
          continue
        }
        const controller = new AbortController()
        activeController = controller
        const startedAt = Date.now()
        let headerTimedOut = false
        const headerTimeout = Math.max(
          1,
          Math.min(upstream.responseTimeoutMs, deadline - startedAt)
        )
        const headerTimer = setTimeout(() => {
          headerTimedOut = true
          controller.abort()
        }, headerTimeout)
        headerTimer.unref()
        try {
          const response = await fetch(upstream.baseUrl + '/chat/completions', {
            method: 'POST',
            headers: this.upstreamHeaders(upstream, input.callId),
            body: JSON.stringify({
              ...upstreamBody,
              model: this.upstreamModel(upstream, input.body.model)
            }),
            signal: controller.signal
          })
          clearTimeout(headerTimer)
          if (response.status === 404) {
            await response.body?.cancel().catch(() => undefined)
            rateReservation.commit(0)
            circuit.recordRejection(404, Date.now() - startedAt)
            throw new AppError(404, 'model_not_found', 'The upstream model was not found.')
          }
          if (!response.ok) {
            rateReservation.commit(0)
            const retryAfterSeconds = this.retryAfterSeconds(response.headers.get('retry-after'))
            if (this.isRetryableStatus(response.status)) {
              await response.body?.cancel().catch(() => undefined)
              if (response.status === 429 && retryAfterSeconds !== null) {
                circuit.recordBackoff('http_429', Date.now() - startedAt, retryAfterSeconds * 1000)
              } else {
                this.recordCircuitFailure(
                  index,
                  circuit,
                  `http_${response.status}`,
                  Date.now() - startedAt,
                  { operation: 'stream', callId: input.callId }
                )
              }
              lastError = new AppError(
                502,
                'upstream_error',
                'The upstream model request failed.',
                {
                  upstreamStatus: response.status,
                  upstreamRequestId: response.headers.get('x-request-id'),
                  retryAfterSeconds
                }
              )
              continue
            }
            const rejection = await this.describeUpstreamRejection(response, {
              upstream: upstream.name,
              operation: 'stream',
              callId: input.callId,
              sessionId: input.attribution.sessionId,
              model: input.body.model
            })
            circuit.recordRejection(response.status, Date.now() - startedAt)
            throw rejection
          }
          if (!response.body) {
            rateReservation.commit(rateTokenCost)
            this.recordCircuitFailure(
              index,
              circuit,
              'upstream_stream_missing',
              Date.now() - startedAt,
              { operation: 'stream', callId: input.callId }
            )
            throw new AppError(
              502,
              'upstream_stream_missing',
              'The upstream returned no streaming body.',
              { billingUncertain: true }
            )
          }
          upstreamResponse = response
          selectedUpstream = upstream
          selectedRateReservation = rateReservation
          selectedCircuit = circuit
          selectedCircuitIndex = index
          selectedStartedAt = startedAt
          selectedRateTokenCost = rateTokenCost
          selectedRouteOrder = index + 1
          break
        } catch (error) {
          clearTimeout(headerTimer)
          if (error instanceof AppError) {
            // Status branches above already settled; this only covers unexpected errors.
            rateReservation.commit(isBillingUncertain(error) ? rateTokenCost : 0)
            throw error
          }
          if (abortReason === 'upstream_duration_limit') {
            rateReservation.commit(rateTokenCost)
            throw new AppError(
              504,
              abortReason,
              'The upstream model request exceeded its maximum duration.'
            )
          }
          if (abortReason === 'client_disconnected') {
            rateReservation.commit(rateTokenCost)
            throw new AppError(
              408,
              abortReason,
              'The client disconnected before the stream started.'
            )
          }
          const code = headerTimedOut
            ? 'upstream_response_timeout'
            : error instanceof Error && error.name === 'AbortError'
              ? 'upstream_timeout'
              : 'upstream_unreachable'
          this.recordCircuitFailure(index, circuit, code, Date.now() - startedAt, {
            operation: 'stream',
            callId: input.callId
          })
          const failure = new AppError(
            code === 'upstream_unreachable' ? 502 : 504,
            code,
            code === 'upstream_unreachable'
              ? 'The upstream model service could not be reached.'
              : 'The upstream model request timed out.',
            { billingUncertain: !isDefinitelyUnsentNetworkError(error) }
          )
          if (!isDefinitelyUnsentNetworkError(error)) {
            rateReservation.commit(rateTokenCost)
            throw failure
          }
          rateReservation.cancel()
          lastError = failure
          continue
        }
      }
      if (!upstreamResponse || !selectedUpstream) {
        if (abortReason === 'client_disconnected') {
          throw new AppError(408, abortReason, 'The client disconnected before the stream started.')
        }
        if (abortReason === 'upstream_duration_limit') {
          throw new AppError(
            504,
            abortReason,
            'The upstream model request exceeded its maximum duration.'
          )
        }
        const failure = selectModelGatewayFailure(lastError, rateLimitError)
        if (failure) throw failure
        throw new AppError(
          503,
          'model_upstream_unavailable',
          'No model upstream is currently available.',
          {
            retryAfterSeconds: this.soonestRetryAfterSeconds()
          }
        )
      }

      resetIdleTimer()
      sink.start({
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
        'x-soma-reservation-id': reservation.reservationId,
        'x-soma-model-route': String(selectedRouteOrder)
      })
      streamStarted = true
      disconnectCleanup = sink.onDisconnect(() => abortUpstream('client_disconnected'))

      const collector = new UpstreamSseUsageCollector()
      const rewriter = new GatewayCallIdSseRewriter(input.callId)
      if (!upstreamResponse.body) {
        throw new AppError(
          502,
          'upstream_stream_missing',
          'The upstream returned no streaming body.'
        )
      }
      const reader = upstreamResponse.body.getReader()
      let streamedBytes = 0
      for (;;) {
        resetIdleTimer()
        const next = await reader.read()
        if (next.done) break
        resetIdleTimer()
        streamedBytes += next.value.byteLength
        if (streamedBytes > gateway.maxResponseBytes) {
          await reader.cancel().catch(() => undefined)
          throw new AppError(
            502,
            'upstream_response_too_large',
            'The upstream response exceeded the gateway size limit.',
            { maxResponseBytes: gateway.maxResponseBytes }
          )
        }
        collector.feed(next.value)
        if (!sink.isConnected()) {
          abortUpstream('client_disconnected')
          selectedCircuit?.recordReachable()
          selectedRateReservation?.commit(selectedRateTokenCost)
          await this.markPendingBestEffort(
            input.userId,
            reservation.reservationId,
            null,
            collector.providerRequestId,
            'client_disconnected'
          )
          return {
            completed: false,
            reservationId: reservation.reservationId,
            settlementStatus: 'pending',
            reason: 'client_disconnected'
          }
        }
        for (const chunk of rewriter.feed(next.value)) {
          if (!(await this.writeStreamChunk(sink, chunk, gateway.streamDrainTimeoutMs))) {
            abortUpstream('client_backpressure_timeout')
            throw new AppError(
              408,
              'client_backpressure_timeout',
              'The client was too slow to consume the model stream.'
            )
          }
        }
      }
      if (idleTimer) clearTimeout(idleTimer)
      collector.end()
      for (const chunk of rewriter.end()) {
        if (!(await this.writeStreamChunk(sink, chunk, gateway.streamDrainTimeoutMs))) {
          abortUpstream('client_backpressure_timeout')
          throw new AppError(
            408,
            'client_backpressure_timeout',
            'The client was too slow to consume the model stream.'
          )
        }
      }
      if (!sink.isConnected()) {
        selectedCircuit?.recordReachable()
        selectedRateReservation?.commit(selectedRateTokenCost)
        await this.markPendingBestEffort(
          input.userId,
          reservation.reservationId,
          null,
          collector.providerRequestId,
          'client_disconnected'
        )
        return {
          completed: false,
          reservationId: reservation.reservationId,
          settlementStatus: 'pending',
          reason: 'client_disconnected'
        }
      }
      if (!collector.usage) {
        selectedRateReservation?.commit(selectedRateTokenCost)
        if (selectedCircuit) {
          this.recordCircuitFailure(
            selectedRouteOrder - 1,
            selectedCircuit,
            'upstream_usage_missing',
            Date.now() - selectedStartedAt,
            { operation: 'stream', callId: input.callId }
          )
        }
        await this.markPendingBestEffort(
          input.userId,
          reservation.reservationId,
          null,
          collector.providerRequestId,
          'upstream_usage_missing'
        )
        await this.writeStreamError(
          sink,
          'upstream_usage_missing',
          'The upstream stream did not return billable usage.'
        )
        return {
          completed: false,
          reservationId: reservation.reservationId,
          settlementStatus: 'pending',
          reason: 'upstream_usage_missing'
        }
      }

      let usageCounts: ReturnType<typeof normalizeUpstreamUsage>
      try {
        usageCounts = normalizeUpstreamUsage(collector.usage)
      } catch (error) {
        selectedRateReservation?.commit(selectedRateTokenCost)
        await this.markPendingBestEffort(
          input.userId,
          reservation.reservationId,
          null,
          collector.providerRequestId,
          'upstream_usage_invalid'
        )
        if (selectedCircuit) {
          this.recordCircuitFailure(
            selectedRouteOrder - 1,
            selectedCircuit,
            'upstream_usage_invalid',
            Date.now() - selectedStartedAt,
            { operation: 'stream', callId: input.callId }
          )
        }
        await this.writeStreamError(
          sink,
          'upstream_usage_invalid',
          error instanceof AppError ? error.message : 'The upstream stream returned invalid usage.'
        )
        return {
          completed: false,
          reservationId: reservation.reservationId,
          settlementStatus: 'pending',
          reason: 'upstream_usage_invalid'
        }
      }

      this.outputTokenEstimators[selectedCircuitIndex]?.record(
        this.outputEstimateKey(selectedUpstream, input.body.model),
        Number(usageCounts.outputTokens)
      )
      selectedRateReservation?.commit(
        Number(usageCounts.inputTokens + usageCounts.cachedInputTokens + usageCounts.outputTokens)
      )
      selectedCircuit?.recordSuccess(Date.now() - selectedStartedAt)

      const providerCostRates =
        selectedUpstream.providerCostRates ??
        providerCostRatesFromSnapshot(reservation.priceSnapshot)
      const providerCost = providerCostRates
        ? {
            provider: selectedUpstream.name,
            providerEventId: collector.providerRequestId,
            costMicros: calculateProviderCostMicros(providerCostRates, {
              inputTokens: usageCounts.inputTokens,
              cachedInputTokens: usageCounts.cachedInputTokens,
              outputTokens: usageCounts.outputTokens
            }),
            currency: 'CNY' as const,
            occurredAt: null
          }
        : null

      await this.markPendingBestEffort(
        input.userId,
        reservation.reservationId,
        usageCounts,
        collector.providerRequestId,
        'settlement_pending',
        providerCost
      )

      let settlement: Awaited<ReturnType<ModelUsageService['settleWithClient']>> | null = null
      try {
        settlement = await withTransaction(this.pool, (client) =>
          this.modelUsageService.settleWithClient(client, {
            userId: input.userId,
            reservationId: reservation.reservationId,
            inputTokens: usageCounts.inputTokens,
            cachedInputTokens: usageCounts.cachedInputTokens,
            outputTokens: usageCounts.outputTokens,
            providerRequestId: collector.providerRequestId,
            providerCost,
            idempotencyKey: `settle:${input.callId}`
          })
        )
      } catch (error) {
        this.logger?.error(
          {
            reservationId: reservation.reservationId,
            callId: input.callId,
            err: error
          },
          'model stream completed but settlement remains pending'
        )
      }

      if (settlement) {
        await this.writeStreamChunk(
          sink,
          new TextEncoder().encode(
            `: soma-usage ${JSON.stringify({
              usageId: settlement.usage.usageId,
              chargedPoints: settlement.usage.chargedPoints,
              balanceAfter: settlement.usage.balanceAfter
            })}\n\n`
          ),
          gateway.streamDrainTimeoutMs
        )
      }
      sink.end()
      return {
        completed: Boolean(settlement),
        reservationId: reservation.reservationId,
        usageId: settlement?.usage.usageId,
        chargedPoints: settlement?.usage.chargedPoints,
        balanceAfter: settlement?.usage.balanceAfter,
        settlementStatus: settlement ? 'settled' : 'pending',
        reason: settlement ? undefined : 'settlement_pending'
      }
    } catch (error) {
      const reason =
        abortReason ?? (error instanceof AppError ? error.code : 'upstream_stream_failed')
      // Only reached for a stream that never produced billable usage; keep the provider window
      // conservative rather than pretending the request was free.
      selectedRateReservation?.commit(selectedRateTokenCost)
      if (streamStarted && selectedCircuit) {
        if (reason === 'client_disconnected' || reason === 'client_backpressure_timeout') {
          selectedCircuit.recordReachable()
        } else if (
          reason !== 'upstream_usage_missing' &&
          reason !== 'upstream_usage_invalid' &&
          selectedCircuitIndex >= 0
        ) {
          this.recordCircuitFailure(
            selectedCircuitIndex,
            selectedCircuit,
            reason,
            Date.now() - selectedStartedAt,
            { operation: 'stream', callId: input.callId }
          )
        }
      }
      if (streamStarted) {
        await this.markPendingBestEffort(
          input.userId,
          reservation.reservationId,
          null,
          null,
          reason
        )
      } else if (isBillingUncertain(error)) {
        await this.markPendingBestEffort(
          input.userId,
          reservation.reservationId,
          null,
          null,
          this.releaseReason(error, 'upstream_billing_uncertain')
        )
      } else {
        await this.releaseBestEffort(input.userId, reservation.reservationId, reason)
      }
      if (!streamStarted) throw error
      if (sink.isConnected()) {
        const message =
          reason === 'upstream_idle_timeout'
            ? 'The upstream model stream was idle for too long.'
            : reason === 'upstream_duration_limit'
              ? 'The upstream model request exceeded its maximum duration.'
              : error instanceof Error
                ? error.message
                : 'The upstream stream failed.'
        await this.writeStreamError(sink, reason, message)
      }
      return {
        completed: false,
        reservationId: reservation.reservationId,
        reason
      }
    } finally {
      if (idleTimer) clearTimeout(idleTimer)
      clearTimeout(durationTimer)
      disconnectCleanup?.()
      input.signal?.removeEventListener('abort', abortOnClient)
    }
  }

  private async writeStreamChunk(
    sink: ModelGatewayStreamSink,
    chunk: Uint8Array,
    timeoutMs: number
  ): Promise<boolean> {
    if (!sink.isConnected()) return false
    try {
      if (sink.write(chunk)) return true
      return await sink.waitForDrain(timeoutMs)
    } catch {
      return false
    }
  }

  private async writeStreamError(
    sink: ModelGatewayStreamSink,
    code: string,
    message: string
  ): Promise<void> {
    await this.writeStreamChunk(
      sink,
      new TextEncoder().encode(
        `event: soma.error\ndata: ${JSON.stringify({ error: { code, message } })}\n\n`
      ),
      10_000
    )
    sink.end()
  }

  private upstreamHeaders(upstream: ModelGatewayUpstream, callId: string): Record<string, string> {
    return {
      'content-type': 'application/json',
      authorization: `Bearer ${upstream.apiKey}`,
      'x-soma-call-id': callId,
      'idempotency-key': callId
    }
  }

  // Preserve a genuine client-side rejection instead of disguising it as a gateway outage.
  // Collapsing every non-retryable 4xx into 502 threw away the provider's own wording, which the
  // desktop client uses to recognize an over-long context ("maximum context length", "prompt is too
  // long", "request too large") and to compact + replay the session automatically. It also hid the
  // real status and request id from operators, so a 0.9 second rejection looked like a mystery 5xx.
  private async describeUpstreamRejection(
    response: Response,
    context: {
      upstream: string
      operation: 'chat' | 'stream' | 'probe'
      callId?: string
      sessionId?: string | null
      model: string
    }
  ): Promise<AppError> {
    const status = response.status
    const upstreamRequestId = response.headers.get('x-request-id')
    const payload = await this.readUpstreamErrorPayload(response)
    const rejection = classifyUpstreamRejection(status, upstreamRequestId, payload)
    this.logger?.warn(
      {
        upstream: context.upstream,
        operation: context.operation,
        callId: context.callId ?? undefined,
        sessionId: context.sessionId ?? undefined,
        model: context.model,
        upstreamStatus: rejection.status,
        upstreamRequestId: rejection.upstreamRequestId ?? undefined,
        upstreamErrorCode: rejection.upstreamErrorCode ?? undefined,
        upstreamMessage: rejection.upstreamMessage?.slice(0, 500)
      },
      'upstream rejected the model request'
    )
    return new AppError(rejection.status, rejection.code, rejection.message, {
      upstreamStatus: rejection.status,
      upstreamRequestId: rejection.upstreamRequestId ?? undefined,
      upstreamErrorCode: rejection.upstreamErrorCode ?? undefined,
      upstreamMessage: rejection.upstreamMessage ?? undefined
    })
  }

  private async readUpstreamErrorPayload(
    response: Response
  ): Promise<Record<string, unknown> | null> {
    if (!response.body) return null
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let totalBytes = 0
    // A rejection body is tiny, but never let a stalled upstream hold the client connection open.
    const timer = setTimeout(() => {
      void reader.cancel().catch(() => undefined)
    }, UPSTREAM_ERROR_BODY_TIMEOUT_MS)
    timer.unref()
    try {
      for (;;) {
        const next = await reader.read()
        if (next.done) break
        totalBytes += next.value.byteLength
        if (totalBytes > UPSTREAM_ERROR_BODY_MAX_BYTES) {
          await reader.cancel().catch(() => undefined)
          break
        }
        chunks.push(next.value)
      }
    } catch {
      return null
    } finally {
      clearTimeout(timer)
      reader.releaseLock()
    }
    if (chunks.length === 0) return null
    try {
      const parsed: unknown = JSON.parse(
        Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8')
      )
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }

  private async readJsonResponseWithLimit(
    response: Response,
    maxBytes: number
  ): Promise<Record<string, unknown>> {
    if (!response.body) {
      throw new AppError(502, 'upstream_invalid_json', 'The upstream returned no response body.', {
        billingUncertain: true
      })
    }
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let totalBytes = 0
    for (;;) {
      const next = await reader.read()
      if (next.done) break
      totalBytes += next.value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new AppError(
          502,
          'upstream_response_too_large',
          'The upstream response exceeded the gateway size limit.',
          { billingUncertain: true, maxResponseBytes: maxBytes }
        )
      }
      chunks.push(next.value)
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8'))
    } catch {
      throw new AppError(
        502,
        'upstream_invalid_json',
        'The upstream returned an invalid response.',
        { billingUncertain: true }
      )
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new AppError(
        502,
        'upstream_invalid_json',
        'The upstream returned an invalid response.',
        { billingUncertain: true }
      )
    }
    return parsed as Record<string, unknown>
  }

  private async callNonStreamingUpstream(
    gateway: NonNullable<AppConfig['modelGateway']>,
    clientModel: string,
    body: Record<string, unknown>,
    callId: string,
    maxInputTokens: number,
    requestedMaxOutput: number,
    signal?: AbortSignal,
    attribution?: UsageAttribution
  ): Promise<{
    responseBody: Record<string, unknown>
    upstream: ModelGatewayUpstream
    upstreamIndex: number
    rateTokenCost: number
    rateReservation: UpstreamRateReservation
  }> {
    const deadline = Date.now() + gateway.maxDurationMs
    let lastError: AppError | null = null
    let rateLimitError: AppError | undefined
    for (const [index, upstream] of gateway.upstreams.entries()) {
      if (Date.now() >= deadline) break
      if (!this.circuits[index]!.isAvailable()) continue
      const rateTokenCost =
        maxInputTokens +
        this.outputTokenEstimators[index]!.estimate(
          this.outputEstimateKey(upstream, clientModel),
          requestedMaxOutput
        )
      let rateReservation: UpstreamRateReservation
      try {
        rateReservation = await this.rateLimiters[index]!.acquire(
          rateTokenCost,
          Math.min(deadline, Date.now() + upstream.queueTimeoutMs),
          signal
        )
      } catch (error) {
        if (error instanceof AppError && error.code === 'model_upstream_rate_limited') {
          lastError = error
          rateLimitError = retainModelGatewayRateLimit(rateLimitError, error)
          continue
        }
        throw error
      }
      const circuit = this.circuits[index]!
      if (!circuit.claimAttempt()) {
        rateReservation.cancel()
        continue
      }
      const startedAt = Date.now()
      const controller = new AbortController()
      const abortOnClient = (): void => controller.abort()
      if (signal?.aborted) controller.abort()
      else signal?.addEventListener('abort', abortOnClient, { once: true })
      let headerTimedOut = false
      const headerTimeout = Math.max(1, Math.min(upstream.responseTimeoutMs, deadline - startedAt))
      const headerTimer = setTimeout(() => {
        headerTimedOut = true
        controller.abort()
      }, headerTimeout)
      headerTimer.unref()
      try {
        const response = await fetch(upstream.baseUrl + '/chat/completions', {
          method: 'POST',
          headers: this.upstreamHeaders(upstream, callId),
          body: JSON.stringify({
            ...body,
            model: this.upstreamModel(upstream, clientModel)
          }),
          signal: controller.signal
        })
        clearTimeout(headerTimer)
        if (response.status === 404) {
          await response.body?.cancel().catch(() => undefined)
          rateReservation.commit(0)
          circuit.recordRejection(404, Date.now() - startedAt)
          throw new AppError(404, 'model_not_found', 'The upstream model was not found.')
        }
        if (!response.ok) {
          const upstreamRequestId = response.headers.get('x-request-id')
          const retryAfterSeconds = this.retryAfterSeconds(response.headers.get('retry-after'))
          if (this.isRetryableStatus(response.status)) {
            await response.body?.cancel().catch(() => undefined)
            rateReservation.commit(0)
            if (response.status === 429 && retryAfterSeconds !== null) {
              circuit.recordBackoff('http_429', Date.now() - startedAt, retryAfterSeconds * 1000)
            } else {
              this.recordCircuitFailure(
                index,
                circuit,
                `http_${response.status}`,
                Date.now() - startedAt,
                { operation: 'chat', callId }
              )
            }
            lastError = new AppError(502, 'upstream_error', 'The upstream model request failed.', {
              upstreamStatus: response.status,
              upstreamRequestId,
              retryAfterSeconds
            })
            continue
          }
          const rejection = await this.describeUpstreamRejection(response, {
            upstream: upstream.name,
            operation: 'chat',
            callId,
            sessionId: attribution?.sessionId,
            model: clientModel
          })
          circuit.recordRejection(response.status, Date.now() - startedAt)
          throw rejection
        }

        let bodyTimedOut = false
        const bodyTimer = setTimeout(
          () => {
            bodyTimedOut = true
            controller.abort()
          },
          Math.max(1, deadline - Date.now())
        )
        bodyTimer.unref()
        let responseBody: Record<string, unknown>
        try {
          responseBody = await this.readJsonResponseWithLimit(response, gateway.maxResponseBytes)
        } catch (error) {
          if (error instanceof AppError) {
            this.recordCircuitFailure(index, circuit, error.code, Date.now() - startedAt, {
              operation: 'chat',
              callId
            })
            throw error
          }
          if (bodyTimedOut || controller.signal.aborted) {
            this.recordCircuitFailure(index, circuit, 'upstream_timeout', Date.now() - startedAt, {
              operation: 'chat',
              callId
            })
            throw new AppError(504, 'upstream_timeout', 'The upstream model request timed out.', {
              billingUncertain: true
            })
          }
          this.recordCircuitFailure(
            index,
            circuit,
            'upstream_invalid_json',
            Date.now() - startedAt,
            { operation: 'chat', callId }
          )
          throw new AppError(
            502,
            'upstream_invalid_json',
            'The upstream returned an invalid response.',
            { billingUncertain: true }
          )
        } finally {
          clearTimeout(bodyTimer)
        }

        circuit.recordSuccess(Date.now() - startedAt)
        return { responseBody, upstream, upstreamIndex: index, rateTokenCost, rateReservation }
      } catch (error) {
        clearTimeout(headerTimer)
        if (error instanceof AppError) {
          // Status branches above already settled; this only covers unexpected errors.
          rateReservation.commit(isBillingUncertain(error) ? rateTokenCost : 0)
          throw error
        }
        if (signal?.aborted) {
          rateReservation.commit(rateTokenCost)
          throw new AppError(
            408,
            'client_disconnected',
            'The client disconnected before the call completed.',
            { billingUncertain: true }
          )
        }
        const code = headerTimedOut
          ? 'upstream_response_timeout'
          : error instanceof Error && error.name === 'AbortError'
            ? 'upstream_timeout'
            : 'upstream_unreachable'
        this.recordCircuitFailure(index, circuit, code, Date.now() - startedAt, {
          operation: 'chat',
          callId
        })
        const billingUncertain =
          code !== 'upstream_unreachable' || !isDefinitelyUnsentNetworkError(error)
        const failure = new AppError(
          code === 'upstream_unreachable' ? 502 : 504,
          code,
          code === 'upstream_unreachable'
            ? 'The upstream model service could not be reached.'
            : 'The upstream model request timed out.',
          { billingUncertain }
        )
        if (billingUncertain) {
          rateReservation.commit(rateTokenCost)
          throw failure
        }
        rateReservation.cancel()
        lastError = failure
        continue
      } finally {
        signal?.removeEventListener('abort', abortOnClient)
      }
    }
    const failure = selectModelGatewayFailure(lastError, rateLimitError)
    if (failure) throw failure
    throw new AppError(
      503,
      'model_upstream_unavailable',
      'No model upstream is currently available.',
      {
        retryAfterSeconds: this.soonestRetryAfterSeconds()
      }
    )
  }

  private upstreamModel(upstream: ModelGatewayUpstream, clientModel: string): string {
    return upstream.models[clientModel] ?? clientModel
  }

  private outputEstimateKey(upstream: ModelGatewayUpstream, clientModel: string): string {
    return `${upstream.name}:${this.upstreamModel(upstream, clientModel)}`
  }

  private isRetryableStatus(status: number): boolean {
    // 402 means the upstream account itself cannot pay. That is a provider-side
    // outage for our users, never a user-balance signal (the user gate runs
    // before any upstream call), so the next upstream must be tried.
    return (
      status === 401 ||
      status === 402 ||
      status === 403 ||
      status === 408 ||
      status === 425 ||
      status === 429 ||
      status >= 500
    )
  }

  private retryAfterSeconds(value: string | null): number | null {
    if (!value) return null
    const trimmed = value.trim()
    if (/^[0-9]+$/u.test(trimmed)) return Math.min(3600, Number(trimmed))
    const retryAt = Date.parse(trimmed)
    if (!Number.isFinite(retryAt)) return null
    return Math.min(3600, Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)))
  }

  private recordCircuitFailure(
    index: number,
    circuit: UpstreamCircuit,
    errorCode: string,
    latencyMs: number,
    context: Record<string, unknown>
  ): void {
    const before = circuit.snapshot().state
    circuit.recordFailure(errorCode, latencyMs)
    const after = circuit.snapshot()
    this.logger?.warn(
      {
        upstream: circuit.name,
        upstreamId: this.upstreamId(index),
        errorCode,
        latencyMs,
        stateBefore: before,
        stateAfter: after.state,
        retryAfterSeconds: after.retryAfterSeconds,
        ...context
      },
      after.state === 'open' && before !== 'open'
        ? 'model gateway upstream circuit opened'
        : 'model gateway upstream attempt failed'
    )
  }

  private soonestRetryAfterSeconds(): number {
    const values = this.circuits
      .map((circuit) => circuit.snapshot().retryAfterSeconds)
      .filter((value) => value > 0)
    return values.length === 0 ? 1 : Math.min(...values)
  }

  private upstreamId(index: number): string {
    if (index === 0) return 'primary'
    if (index === 1) return 'secondary'
    if (index === 2) return 'tertiary'
    return `upstream-${index + 1}`
  }

  private releaseReason(error: unknown, fallback: string): string {
    return error instanceof AppError ? error.code : fallback
  }

  private async markPendingBestEffort(
    userId: string,
    reservationId: string,
    usage: { inputTokens: bigint; cachedInputTokens: bigint; outputTokens: bigint } | null,
    providerRequestId: string | null,
    reason: string,
    providerCost?: ProviderCostInput | null
  ): Promise<void> {
    try {
      await withTransaction(this.pool, (client) =>
        this.modelUsageService.markPendingSettlementWithClient(client, {
          userId,
          reservationId,
          inputTokens: usage?.inputTokens ?? null,
          cachedInputTokens: usage?.cachedInputTokens ?? null,
          outputTokens: usage?.outputTokens ?? null,
          providerRequestId,
          providerCost: providerCost ?? null,
          reason
        })
      )
    } catch (error) {
      this.logger?.error(
        { reservationId, reason, err: error },
        'failed to persist pending model settlement'
      )
    }
  }

  private async releaseBestEffort(
    userId: string,
    reservationId: string,
    reason: string
  ): Promise<void> {
    try {
      await withTransaction(this.pool, (client) =>
        this.modelUsageService.releaseWithClient(client, {
          userId,
          reservationId,
          reason,
          idempotencyKey: `release:${reservationId}`
        })
      )
    } catch {
      // The original upstream or settlement error is more actionable. A retained
      // hold is visible to operators through the reservation expiry index.
    }
  }
}

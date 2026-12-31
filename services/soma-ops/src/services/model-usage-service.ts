import type { AppConfig } from '../config.js'
import type pg from 'pg'
import { ensureCreditAccount, getReservedPoints } from '../db/ledger.js'
import { getModelBudgetSettings } from '../db/settings.js'
import { withTransaction, type DatabaseClient } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'
import { calculateUsagePoints, toSafeNumber } from '../lib/money.js'
import type { CreditService, UsageAttribution, UsageChargeResult } from './credit-service.js'

export interface UsageReservationInput extends UsageAttribution {
  userId: string
  modelKey: string
  maxInputTokens: bigint
  maxCachedInputTokens: bigint
  maxOutputTokens: bigint
  idempotencyKey: string
  ttlSeconds?: number
  metadata?: Record<string, unknown>
}

export interface UsageReservationResult {
  reservationId: string
  status: 'reserved' | 'in_flight' | 'pending_settlement' | 'settled' | 'released'
  modelKey: string
  reservedPoints: number
  reservedTokens: {
    inputTokens: number
    cachedInputTokens: number
    outputTokens: number
  }
  balance: number
  reservedPointsTotal: number
  availableBalance: number
  expiresAt: Date
  priceSnapshot: Record<string, unknown>
  attribution: UsageAttribution
}

export interface UsageSettlementInput {
  userId: string
  reservationId: string
  inputTokens: bigint
  cachedInputTokens: bigint
  outputTokens: bigint
  providerRequestId?: string | null
  providerCost?: ProviderCostInput | null
  idempotencyKey: string
}

export interface ProviderCostInput {
  provider: string
  providerEventId?: string | null
  costMicros: bigint
  currency: 'CNY'
  occurredAt?: Date | null
}

export interface UsageSettlementResult {
  reservationId: string
  status: 'settled'
  reservedPoints: number
  releasedPoints: number
  usage: UsageChargeResult
  alreadySettled: boolean
}

export interface UsageReleaseInput {
  userId: string
  reservationId: string
  reason: string
  idempotencyKey: string
}

export interface UsageReleaseResult {
  reservationId: string
  status: 'released'
  releasedPoints: number
  alreadyReleased: boolean
}

export interface UsagePendingSettlementInput {
  userId: string
  reservationId: string
  inputTokens?: bigint | null
  cachedInputTokens?: bigint | null
  outputTokens?: bigint | null
  providerRequestId?: string | null
  providerCost?: ProviderCostInput | null
  reason: string
}

export interface PendingSettlementRetryResult {
  checked: number
  settled: number
  failed: number
}

export interface PendingSettlementBacklog {
  pending: number
  stuck: number
  maxAttempts: number
  oldestPendingAt: Date | null
  oldestStuckAt: Date | null
}

interface StoredReservationRow {
  id: string
  user_id: string
  model_price_id: string
  model_key: string
  max_input_tokens: string
  max_cached_input_tokens: string
  max_output_tokens: string
  reserved_points: string
  price_snapshot: Record<string, unknown>
  status: 'reserved' | 'in_flight' | 'pending_settlement' | 'settled' | 'released'
  project_id: string | null
  session_id: string | null
  case_id: string | null
  call_id: string | null
  framework_id: string | null
  expires_at: Date
  actual_input_tokens?: string | null
  actual_cached_input_tokens?: string | null
  actual_output_tokens?: string | null
  provider_request_id?: string | null
  provider_cost_snapshot?: Record<string, unknown> | null
  settlement_attempts?: number
  settlement_next_attempt_at?: Date | null
}

interface StoredUsageRow {
  id: string
  model_key: string
  input_tokens: string
  cached_input_tokens: string
  output_tokens: string
  charged_points: string
  trial_points_charged: string
  trial_points_remaining_after: string | null
  price_snapshot: Record<string, unknown>
  balance_after: string | null
}

function attributionFromRow(row: StoredReservationRow): UsageAttribution {
  return {
    projectId: row.project_id,
    sessionId: row.session_id,
    caseId: row.case_id,
    callId: row.call_id,
    frameworkId: row.framework_id
  }
}

function snapshotInteger(snapshot: Record<string, unknown>, key: string): bigint {
  const value = snapshot[key]
  return value === undefined || value === null ? 0n : BigInt(String(value))
}

function providerCostSnapshot(cost: ProviderCostInput): Record<string, unknown> {
  return {
    provider: cost.provider,
    providerEventId: cost.providerEventId ?? null,
    costMicros: cost.costMicros.toString(),
    currency: cost.currency,
    occurredAt: cost.occurredAt?.toISOString() ?? null
  }
}

function providerCostFromSnapshot(
  value: Record<string, unknown> | null | undefined
): ProviderCostInput | null {
  if (!value || typeof value !== 'object') return null
  const provider = value.provider
  const costMicros = value.costMicros
  if (
    typeof provider !== 'string' ||
    typeof costMicros !== 'string' ||
    !/^[0-9]+$/u.test(costMicros)
  ) {
    return null
  }
  if (value.currency !== 'CNY') return null
  const occurredAt = typeof value.occurredAt === 'string' ? new Date(value.occurredAt) : null
  return {
    provider,
    providerEventId: typeof value.providerEventId === 'string' ? value.providerEventId : null,
    costMicros: BigInt(costMicros),
    currency: 'CNY',
    occurredAt: occurredAt && Number.isFinite(occurredAt.getTime()) ? occurredAt : null
  }
}

function settlementErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.slice(0, 512)
}

export class ModelUsageService {
  constructor(
    private readonly config: AppConfig,
    private readonly creditService: CreditService,
    private readonly pool: pg.Pool
  ) {}

  async expireTrialCreditForReservation(userId: string): Promise<void> {
    // Commit trial expiry in its own transaction before admission. Otherwise a
    // subsequent insufficient-balance error rolls the expiry back with the
    // failed reservation and leaves expired trial points spendable.
    await this.creditService.expireTrialCredit(userId)
  }

  async reserveWithClient(
    client: DatabaseClient,
    input: UsageReservationInput
  ): Promise<UsageReservationResult> {
    const userResult = await client.query<{ status: 'active' | 'banned' | 'deleted' }>(
      'SELECT status FROM users WHERE id = $1 FOR SHARE',
      [input.userId]
    )
    const user = userResult.rows[0]
    if (!user) throw new AppError(404, 'user_not_found', 'User not found.')
    if (user.status === 'banned')
      throw new AppError(403, 'account_banned', 'The account is banned.')
    if (user.status === 'deleted')
      throw new AppError(410, 'account_deleted', 'The account is deleted.')

    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `usage-reservation:${input.userId}:${input.idempotencyKey}`
    ])

    await this.expireStaleReservationsWithClient(client, { userId: input.userId })

    const duplicate = await this.findReservationByIdempotencyKey(
      client,
      input.userId,
      input.idempotencyKey
    )
    if (duplicate) return this.serializeReservation(client, duplicate)

    await this.creditService.expireTrialCreditWithClient(client, input.userId)
    await ensureCreditAccount(client, input.userId)

    const priceResult = await client.query<{
      id: string
      model_key: string
      input_points_per_million: string
      cached_input_points_per_million: string
      output_points_per_million: string
      cost_multiplier_bps: number
      provider_input_cost_micros_per_million: string | null
      provider_cached_input_cost_micros_per_million: string | null
      provider_output_cost_micros_per_million: string | null
      price_version_id: string | null
      price_version_revision: number | null
    }>(
      `SELECT price.id, price.model_key, price.input_points_per_million,
              price.cached_input_points_per_million, price.output_points_per_million,
              price.cost_multiplier_bps,
              price.provider_input_cost_micros_per_million,
              price.provider_cached_input_cost_micros_per_million,
              price.provider_output_cost_micros_per_million,
              version.id AS price_version_id,
              version.revision AS price_version_revision
       FROM model_prices price
       LEFT JOIN LATERAL (
         SELECT id, revision
         FROM model_price_versions
         WHERE model_price_id = price.id
         ORDER BY revision DESC
         LIMIT 1
       ) version ON true
       WHERE price.model_key = $1 AND price.is_active = true AND price.effective_at <= now()`,
      [input.modelKey]
    )
    const price = priceResult.rows[0]
    if (!price)
      throw new AppError(409, 'model_price_unavailable', 'No active price exists for this model.')

    const accountResult = await client.query<{
      balance: string
      outstanding_points: string
      model_access_blocked_at: Date | null
      model_access_block_reason: string | null
    }>(
      `SELECT balance, outstanding_points, model_access_blocked_at, model_access_block_reason
       FROM credit_accounts WHERE user_id = $1 FOR UPDATE`,
      [input.userId]
    )
    const account = accountResult.rows[0]
    if (!account) throw new Error('Credit account is missing after ensureCreditAccount.')
    // Only an explicit administrative hold blocks model access. A refund can no
    // longer create one: a prepaid wallet never carries a balance the user owes.
    if (account.model_access_blocked_at) {
      throw new AppError(
        403,
        'account_billing_hold',
        'Model access is paused until an outstanding refund balance is reconciled.',
        {
          outstandingPoints: toSafeNumber(BigInt(account.outstanding_points), 'outstandingPoints'),
          reason: account.model_access_block_reason ?? 'outstanding_refund_balance'
        }
      )
    }
    const balance = BigInt(account.balance)

    const activeCountResult = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM usage_reservations
       WHERE user_id = $1
         AND status IN ('reserved', 'in_flight')
         AND expires_at > now()`,
      [input.userId]
    )
    const activeCount = Number(activeCountResult.rows[0]?.count ?? '0')
    // A low balance is not a reason to block the first call, but it is a reason
    // to keep one account from running several concurrent calls whose combined
    // settlement could overshoot the remaining points. Nothing is held back:
    // the second call is simply asked to retry after the first settles.
    if (
      this.config.modelGatewayLowBalanceConcurrencyEnabled &&
      balance <= BigInt(this.config.modelGatewayLowBalanceThresholdPoints) &&
      activeCount >= this.config.modelGatewayLowBalanceMaxActiveReservations
    ) {
      throw new AppError(
        429,
        'low_balance_concurrency_limit',
        'Your balance is low, so only one model call can run at a time. Wait for the current task to finish, then try again.',
        {
          limit: this.config.modelGatewayLowBalanceMaxActiveReservations,
          thresholdPoints: this.config.modelGatewayLowBalanceThresholdPoints,
          balance: toSafeNumber(balance, 'balance')
        }
      )
    }
    if (activeCount >= this.config.modelGatewayMaxActiveReservationsPerUser) {
      throw new AppError(
        429,
        'reservation_concurrency_limit',
        'Too many active model reservations.',
        {
          limit: this.config.modelGatewayMaxActiveReservationsPerUser
        }
      )
    }

    // A prepaid wallet admits any call while the balance is positive. Points
    // are charged after the upstream returns, so a call that drains the wallet
    // simply stops the next one. No estimate is held back from the balance:
    // users see and can spend the full amount they topped up.
    const reservedPointsTotal = await getReservedPoints(client, input.userId)
    const availableBalance = balance > reservedPointsTotal ? balance - reservedPointsTotal : 0n
    const priceSnapshot = {
      priceVersionId: price.price_version_id,
      priceVersionRevision: price.price_version_revision,
      inputPointsPerMillion: price.input_points_per_million,
      cachedInputPointsPerMillion: price.cached_input_points_per_million,
      outputPointsPerMillion: price.output_points_per_million,
      costMultiplierBps: price.cost_multiplier_bps,
      providerCostRates:
        price.provider_input_cost_micros_per_million === null ||
        price.provider_cached_input_cost_micros_per_million === null ||
        price.provider_output_cost_micros_per_million === null
          ? null
          : {
              inputMicrosPerMillion: price.provider_input_cost_micros_per_million,
              cachedInputMicrosPerMillion: price.provider_cached_input_cost_micros_per_million,
              outputMicrosPerMillion: price.provider_output_cost_micros_per_million
            },
      rounding: 'ceil_per_request'
    }
    const reservationPrice = {
      inputPointsPerMillion: BigInt(price.input_points_per_million),
      cachedInputPointsPerMillion: BigInt(price.cached_input_points_per_million),
      outputPointsPerMillion: BigInt(price.output_points_per_million),
      costMultiplierBps: BigInt(price.cost_multiplier_bps)
    }
    // Worst-case cost, stored for attribution budgets: a project/session cap
    // must be defended against the largest charge this call could produce.
    const estimatedPoints = calculateUsagePoints(reservationPrice, {
      inputTokens: input.maxInputTokens,
      cachedInputTokens: 0n,
      outputTokens: input.maxOutputTokens
    }).totalPoints
    // Reservations still guard concurrency and attribution budgets, but hold
    // no points: the charge lands on settlement, capped at the balance.
    const reserved = 0n

    await this.assertAttributionBudgets(client, input, estimatedPoints)

    const trialResult = await client.query<{
      points_remaining: string
      expires_at: Date
      eligible_model_keys: string[]
      expired_at: Date | null
    }>(
      `SELECT points_remaining, expires_at, eligible_model_keys, expired_at
       FROM trial_grants WHERE user_id = $1 FOR UPDATE`,
      [input.userId]
    )
    const trial = trialResult.rows[0]
    if (trial && trial.expired_at === null && trial.expires_at.getTime() > Date.now()) {
      const eligibleForModel =
        trial.eligible_model_keys.length === 0 || trial.eligible_model_keys.includes(input.modelKey)
      const trialPoints = BigInt(trial.points_remaining)
      const paidAvailable = availableBalance > trialPoints ? availableBalance - trialPoints : 0n
      if (!eligibleForModel && paidAvailable <= 0n) {
        throw new AppError(
          403,
          'trial_model_not_eligible',
          'The active trial credit can only be used with its configured models.'
        )
      }
    }

    if (balance <= 0n) {
      throw new AppError(402, 'insufficient_balance', 'The credit balance is insufficient.', {
        balance: toSafeNumber(balance, 'balance')
      })
    }

    const ttlSeconds = input.ttlSeconds ?? this.config.modelGatewayReservationTtlSeconds
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000)
    const inserted = await client.query<StoredReservationRow>(
      `INSERT INTO usage_reservations (
         user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
         max_output_tokens, reserved_points, estimated_points, price_snapshot, project_id, session_id,
         case_id, call_id, framework_id, metadata, idempotency_key, expires_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15::jsonb, $16, $17
       )
       ON CONFLICT (user_id, idempotency_key) DO NOTHING
       RETURNING id, user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
                 max_output_tokens, reserved_points, price_snapshot, status, project_id,
                 session_id, case_id, call_id, framework_id, expires_at`,
      [
        input.userId,
        price.id,
        price.model_key,
        input.maxInputTokens.toString(),
        input.maxCachedInputTokens.toString(),
        input.maxOutputTokens.toString(),
        reserved.toString(),
        estimatedPoints.toString(),
        JSON.stringify(priceSnapshot),
        input.projectId ?? null,
        input.sessionId ?? null,
        input.caseId ?? null,
        input.callId ?? null,
        input.frameworkId ?? null,
        JSON.stringify(input.metadata ?? {}),
        input.idempotencyKey,
        expiresAt
      ]
    )
    const row = inserted.rows[0]
    if (!row) {
      const concurrent = await client.query<StoredReservationRow>(
        `SELECT id, user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
                max_output_tokens, reserved_points, price_snapshot, status, project_id,
                session_id, case_id, call_id, framework_id, expires_at
         FROM usage_reservations WHERE user_id = $1 AND idempotency_key = $2 FOR UPDATE`,
        [input.userId, input.idempotencyKey]
      )
      const existing = concurrent.rows[0]
      if (!existing) throw new Error('Usage reservation conflict could not be read.')
      return this.serializeReservation(client, existing)
    }
    return this.serializeReservation(client, row)
  }

  private async assertAttributionBudgets(
    client: DatabaseClient,
    input: UsageReservationInput,
    requestedPoints: bigint
  ): Promise<void> {
    const settings = await getModelBudgetSettings(client)
    if (!settings?.enabled) return

    const scopes: Array<{
      scope: 'project' | 'session' | 'case'
      column: 'project_id' | 'session_id' | 'case_id'
      scopeId: string | null | undefined
      pointsLimit: number
      tokensLimit: number
    }> = [
      {
        scope: 'project',
        column: 'project_id',
        scopeId: input.projectId,
        pointsLimit: settings.projectPointsLimit,
        tokensLimit: settings.projectTokensLimit
      },
      {
        scope: 'session',
        column: 'session_id',
        scopeId: input.sessionId,
        pointsLimit: settings.sessionPointsLimit,
        tokensLimit: settings.sessionTokensLimit
      },
      {
        scope: 'case',
        column: 'case_id',
        scopeId: input.caseId,
        pointsLimit: settings.casePointsLimit,
        tokensLimit: settings.caseTokensLimit
      }
    ]
    const requestedTokens = input.maxInputTokens + input.maxOutputTokens

    for (const { scope, column, scopeId, pointsLimit, tokensLimit } of scopes) {
      if (!scopeId || (pointsLimit <= 0 && tokensLimit <= 0)) continue
      const result = await client.query<{
        used_points: string
        held_points: string
        used_tokens: string
        held_tokens: string
      }>(
        `SELECT
           (SELECT COALESCE(sum(charged_points), 0)::text
            FROM usage_records
            WHERE user_id = $1 AND ${column} = $2) AS used_points,
           (SELECT COALESCE(sum(CASE WHEN estimated_points > 0 THEN estimated_points ELSE reserved_points END), 0)::text
            FROM usage_reservations
            WHERE user_id = $1 AND ${column} = $2
              AND (
                 (status = 'reserved' AND expires_at > now())
                 OR status IN ('in_flight', 'pending_settlement')
              )) AS held_points,
           (SELECT COALESCE(sum(input_tokens + cached_input_tokens + output_tokens), 0)::text
            FROM usage_records
            WHERE user_id = $1 AND ${column} = $2) AS used_tokens,
           (SELECT COALESCE(sum(
              CASE
                WHEN status = 'pending_settlement'
                  AND actual_input_tokens IS NOT NULL
                  AND actual_cached_input_tokens IS NOT NULL
                  AND actual_output_tokens IS NOT NULL
                  THEN actual_input_tokens + actual_cached_input_tokens + actual_output_tokens
                -- max_input_tokens already includes the prompt budget for cached
                -- input. Adding max_cached_input_tokens here would double-count it.
                ELSE max_input_tokens + max_output_tokens
              END), 0)::text
            FROM usage_reservations
            WHERE user_id = $1 AND ${column} = $2
              AND (
                 (status = 'reserved' AND expires_at > now())
                 OR status IN ('in_flight', 'pending_settlement')
              )) AS held_tokens`,
        [input.userId, scopeId]
      )
      const usedPoints = BigInt(result.rows[0]?.used_points ?? '0')
      const heldPoints = BigInt(result.rows[0]?.held_points ?? '0')
      const usedTokens = BigInt(result.rows[0]?.used_tokens ?? '0')
      const heldTokens = BigInt(result.rows[0]?.held_tokens ?? '0')
      const checks = [
        {
          resource: 'points' as const,
          limit: BigInt(pointsLimit),
          used: usedPoints,
          held: heldPoints,
          requested: requestedPoints
        },
        {
          resource: 'tokens' as const,
          limit: BigInt(tokensLimit),
          used: usedTokens,
          held: heldTokens,
          requested: requestedTokens
        }
      ]

      for (const check of checks) {
        if (check.limit <= 0) continue
        const total = check.used + check.held + check.requested
        if (total <= check.limit) continue
        const remaining =
          check.limit > check.used + check.held ? check.limit - check.used - check.held : 0n
        throw new AppError(
          429,
          'budget_exhausted',
          `The ${scope} ${check.resource} budget for this research context is exhausted.`,
          {
            scope,
            scopeId,
            resource: check.resource,
            limitPoints: toSafeNumber(BigInt(pointsLimit), 'limitPoints'),
            usedPoints: toSafeNumber(usedPoints, 'usedPoints'),
            reservedPoints: toSafeNumber(heldPoints, 'reservedPoints'),
            requestedPoints: toSafeNumber(requestedPoints, 'requestedPoints'),
            remainingPoints: toSafeNumber(
              BigInt(pointsLimit) > usedPoints + heldPoints
                ? BigInt(pointsLimit) - usedPoints - heldPoints
                : 0n,
              'remainingPoints'
            ),
            limitTokens: toSafeNumber(BigInt(tokensLimit), 'limitTokens'),
            usedTokens: toSafeNumber(usedTokens, 'usedTokens'),
            reservedTokens: toSafeNumber(heldTokens, 'reservedTokens'),
            requestedTokens: toSafeNumber(requestedTokens, 'requestedTokens'),
            remainingTokens: toSafeNumber(
              BigInt(tokensLimit) > usedTokens + heldTokens
                ? BigInt(tokensLimit) - usedTokens - heldTokens
                : 0n,
              'remainingTokens'
            ),
            limit: toSafeNumber(check.limit, 'limit'),
            used: toSafeNumber(check.used, 'used'),
            reserved: toSafeNumber(check.held, 'reserved'),
            requested: toSafeNumber(check.requested, 'requested'),
            remaining: toSafeNumber(remaining, 'remaining')
          }
        )
      }
    }
  }

  async settleWithClient(
    client: DatabaseClient,
    input: UsageSettlementInput
  ): Promise<UsageSettlementResult> {
    await this.expireStaleReservationsWithClient(client, { userId: input.userId })
    const reservation = await this.lockReservation(client, input.reservationId, input.userId)
    if (reservation.status === 'released') {
      throw new AppError(409, 'reservation_released', 'The reservation was already released.')
    }

    if (reservation.status === 'settled') {
      const prior = await this.getUsageForReservation(client, reservation.id)
      if (!prior) {
        throw new Error('A settled reservation has no usage record.')
      }
      if (
        BigInt(prior.input_tokens) !== input.inputTokens ||
        BigInt(prior.cached_input_tokens) !== input.cachedInputTokens ||
        BigInt(prior.output_tokens) !== input.outputTokens
      ) {
        throw new AppError(
          409,
          'reservation_already_settled',
          'The reservation was settled with different usage.'
        )
      }
      return {
        reservationId: reservation.id,
        status: 'settled',
        reservedPoints: toSafeNumber(reservation.reserved_points, 'reservedPoints'),
        releasedPoints: toSafeNumber(
          BigInt(reservation.reserved_points) > BigInt(prior.charged_points)
            ? BigInt(reservation.reserved_points) - BigInt(prior.charged_points)
            : 0n,
          'releasedPoints'
        ),
        usage: this.usageResultFromStoredRow(prior),
        alreadySettled: true
      }
    }

    if (
      reservation.status === 'pending_settlement' &&
      reservation.actual_input_tokens !== null &&
      reservation.actual_input_tokens !== undefined
    ) {
      if (
        BigInt(reservation.actual_input_tokens ?? '0') !== input.inputTokens ||
        BigInt(reservation.actual_cached_input_tokens ?? '0') !== input.cachedInputTokens ||
        BigInt(reservation.actual_output_tokens ?? '0') !== input.outputTokens
      ) {
        throw new AppError(
          409,
          'reservation_pending_different_usage',
          'The pending settlement was recorded with different usage.'
        )
      }
    }

    // The reservation is an estimate. Once the provider has completed the call,
    // actual usage may exceed that estimate and must still be billed. Direct
    // internal settlements keep the guard for compatibility; gateway calls are
    // moved to pending_settlement before they settle and therefore never lose
    // a completed call because of an estimate mismatch.
    if (reservation.status !== 'pending_settlement') {
      if (input.cachedInputTokens > BigInt(reservation.max_cached_input_tokens)) {
        throw new AppError(
          409,
          'reservation_limit_exceeded',
          'Actual cached input tokens exceed the reservation.'
        )
      }
      if (input.inputTokens + input.cachedInputTokens > BigInt(reservation.max_input_tokens)) {
        throw new AppError(
          409,
          'reservation_limit_exceeded',
          'Actual prompt tokens exceed the reservation.'
        )
      }
      if (input.outputTokens > BigInt(reservation.max_output_tokens)) {
        throw new AppError(
          409,
          'reservation_limit_exceeded',
          'Actual output tokens exceed the reservation.'
        )
      }
    }

    const settled = await client.query(
      `UPDATE usage_reservations
       SET status = 'settled', settled_at = now(), settlement_error = NULL,
           settlement_next_attempt_at = NULL
       WHERE id = $1 AND status IN ('reserved', 'in_flight', 'pending_settlement')`,
      [reservation.id]
    )
    if (settled.rowCount !== 1) {
      throw new AppError(
        409,
        'reservation_state_changed',
        'The reservation state changed; retry the request.'
      )
    }

    const usage = await this.creditService.chargeUsageWithClient(client, {
      userId: reservation.user_id,
      modelKey: reservation.model_key,
      inputTokens: input.inputTokens,
      cachedInputTokens: input.cachedInputTokens,
      outputTokens: input.outputTokens,
      idempotencyKey: `reservation:${reservation.id}`,
      providerRequestId: input.providerRequestId ?? null,
      reservationId: reservation.id,
      modelPriceId: reservation.model_price_id,
      priceSnapshot: reservation.price_snapshot,
      attribution: attributionFromRow(reservation)
    })

    if (input.providerCost) {
      await this.insertProviderCost(client, reservation, usage.usageId, input.providerCost)
    }

    return {
      reservationId: reservation.id,
      status: 'settled',
      reservedPoints: toSafeNumber(reservation.reserved_points, 'reservedPoints'),
      // A cache-aware hold can be smaller than the metered charge, in which
      // case nothing is released and the difference lands in the balance.
      releasedPoints: toSafeNumber(
        BigInt(reservation.reserved_points) > BigInt(usage.chargedPoints)
          ? BigInt(reservation.reserved_points) - BigInt(usage.chargedPoints)
          : 0n,
        'releasedPoints'
      ),
      usage,
      alreadySettled: false
    }
  }

  async markPendingSettlementWithClient(
    client: DatabaseClient,
    input: UsagePendingSettlementInput
  ): Promise<UsageReservationResult> {
    const reservation = await this.lockReservation(client, input.reservationId, input.userId)
    if (reservation.status === 'settled' || reservation.status === 'released') {
      if (reservation.status === 'released') {
        throw new AppError(409, 'reservation_released', 'The reservation was already released.')
      }
      return this.serializeReservation(client, reservation)
    }

    const tokens = [input.inputTokens, input.cachedInputTokens, input.outputTokens]
    const providedTokens = tokens.filter((value) => value !== undefined && value !== null)
    if (providedTokens.length > 0 && providedTokens.length !== tokens.length) {
      throw new AppError(
        400,
        'incomplete_usage',
        'Input, cached input and output token counts must be provided together.'
      )
    }
    const reason = input.reason.trim()
    if (!reason)
      throw new AppError(400, 'settlement_reason_required', 'A settlement reason is required.')

    const updated = await client.query<StoredReservationRow>(
      `UPDATE usage_reservations
       SET status = 'pending_settlement',
           actual_input_tokens = COALESCE($2, actual_input_tokens),
           actual_cached_input_tokens = COALESCE($3, actual_cached_input_tokens),
           actual_output_tokens = COALESCE($4, actual_output_tokens),
           provider_request_id = COALESCE($5, provider_request_id),
           provider_cost_snapshot = COALESCE($6::jsonb, provider_cost_snapshot),
           settlement_error = $7,
           settlement_next_attempt_at = now(),
           released_at = NULL,
           release_reason = NULL
       WHERE id = $1 AND status IN ('reserved', 'in_flight', 'pending_settlement')
       RETURNING id, user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
                 max_output_tokens, reserved_points, price_snapshot, status, project_id,
                 session_id, case_id, call_id, framework_id, expires_at`,
      [
        reservation.id,
        input.inputTokens?.toString() ?? null,
        input.cachedInputTokens?.toString() ?? null,
        input.outputTokens?.toString() ?? null,
        input.providerRequestId ?? null,
        input.providerCost ? JSON.stringify(providerCostSnapshot(input.providerCost)) : null,
        reason.slice(0, 512)
      ]
    )
    const row = updated.rows[0]
    if (!row) {
      throw new AppError(
        409,
        'reservation_state_changed',
        'The reservation state changed; retry the request.'
      )
    }
    return this.serializeReservation(client, row)
  }

  async retryPendingSettlements(limit = 20): Promise<PendingSettlementRetryResult> {
    const pending = await this.pool.query<StoredReservationRow>(
      `SELECT id, user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
              max_output_tokens, reserved_points, price_snapshot, status, project_id,
              session_id, case_id, call_id, framework_id, expires_at,
              actual_input_tokens, actual_cached_input_tokens, actual_output_tokens,
              provider_request_id, provider_cost_snapshot, settlement_attempts,
              settlement_next_attempt_at
       FROM usage_reservations
       WHERE status = 'pending_settlement'
         AND actual_input_tokens IS NOT NULL
         AND actual_cached_input_tokens IS NOT NULL
         AND actual_output_tokens IS NOT NULL
         AND (settlement_next_attempt_at IS NULL OR settlement_next_attempt_at <= now())
       ORDER BY settlement_next_attempt_at NULLS FIRST, updated_at ASC
       LIMIT $1`,
      [Math.max(1, Math.min(100, limit))]
    )

    let settled = 0
    let failed = 0
    for (const row of pending.rows) {
      try {
        await withTransaction(this.pool, (client) =>
          this.settleWithClient(client, {
            userId: row.user_id,
            reservationId: row.id,
            inputTokens: BigInt(row.actual_input_tokens ?? '0'),
            cachedInputTokens: BigInt(row.actual_cached_input_tokens ?? '0'),
            outputTokens: BigInt(row.actual_output_tokens ?? '0'),
            providerRequestId: row.provider_request_id ?? null,
            providerCost: providerCostFromSnapshot(row.provider_cost_snapshot),
            idempotencyKey: `retry:${row.id}`
          })
        )
        settled += 1
      } catch (error) {
        failed += 1
        const attempts = (row.settlement_attempts ?? 0) + 1
        const delaySeconds = Math.min(3600, 30 * 2 ** Math.min(attempts - 1, 7))
        await this.pool.query(
          `UPDATE usage_reservations
           SET settlement_attempts = $2,
               settlement_error = $3,
               settlement_next_attempt_at = now() + ($4::int * interval '1 second')
           WHERE id = $1 AND status = 'pending_settlement'`,
          [row.id, attempts, settlementErrorMessage(error), delaySeconds]
        )
      }
    }
    return { checked: pending.rows.length, settled, failed }
  }

  async pendingSettlementBacklog(stuckAfterAttempts = 5): Promise<PendingSettlementBacklog> {
    const result = await this.pool.query<{
      pending: string
      stuck: string
      max_attempts: number
      oldest_pending_at: Date | null
      oldest_stuck_at: Date | null
    }>(
      `SELECT
         count(*)::text AS pending,
         count(*) FILTER (WHERE settlement_attempts >= $1)::text AS stuck,
         COALESCE(max(settlement_attempts), 0)::int AS max_attempts,
         min(updated_at) AS oldest_pending_at,
         min(updated_at) FILTER (WHERE settlement_attempts >= $1) AS oldest_stuck_at
       FROM usage_reservations
       WHERE status = 'pending_settlement'`,
      [Math.max(1, Math.trunc(stuckAfterAttempts))]
    )
    const row = result.rows[0]
    return {
      pending: Number(row?.pending ?? '0'),
      stuck: Number(row?.stuck ?? '0'),
      maxAttempts: row?.max_attempts ?? 0,
      oldestPendingAt: row?.oldest_pending_at ?? null,
      oldestStuckAt: row?.oldest_stuck_at ?? null
    }
  }

  /**
   * A reservation that was moved to pending_settlement without any recorded
   * usage can never be settled by retryPendingSettlements, because there is
   * nothing to charge against. Without this sweep it stays in the operator
   * queue forever as a hold that no one can resolve.
   *
   * After the grace period the hold is released and the reservation is closed
   * with the reason recorded, matching the existing admin write-off path.
   */
  async releaseOrphanedPendingSettlements(limit = 20): Promise<{
    released: number
    releasedPoints: number
  }> {
    const result = await this.pool.query<{ reserved_points: string }>(
      `WITH stale AS (
         SELECT id
         FROM usage_reservations
         WHERE status = 'pending_settlement'
           AND (
             actual_input_tokens IS NULL
             OR actual_cached_input_tokens IS NULL
             OR actual_output_tokens IS NULL
           )
           AND updated_at <= now() - ($1::int * interval '1 second')
         ORDER BY updated_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT $2
       )
       UPDATE usage_reservations reservation
       SET status = 'released',
           released_at = now(),
           release_reason = 'orphaned_pending_settlement_without_usage',
           settlement_next_attempt_at = NULL
       FROM stale
       WHERE reservation.id = stale.id
       RETURNING reservation.reserved_points`,
      [this.config.modelGatewayOrphanedSettlementGraceSeconds, Math.max(1, Math.min(100, limit))]
    )
    const releasedPoints = result.rows.reduce(
      (total, row) => total + BigInt(row.reserved_points),
      0n
    )
    return {
      released: result.rowCount ?? result.rows.length,
      releasedPoints: toSafeNumber(releasedPoints, 'releasedPoints')
    }
  }

  async writeOffPendingSettlementWithClient(
    client: DatabaseClient,
    input: { userId: string; reservationId: string; reason: string }
  ): Promise<UsageReleaseResult> {
    const reason = input.reason.trim()
    if (!reason)
      throw new AppError(400, 'write_off_reason_required', 'A write-off reason is required.')
    const reservation = await this.lockReservation(client, input.reservationId, input.userId)
    if (reservation.status === 'released') {
      return {
        reservationId: reservation.id,
        status: 'released',
        releasedPoints: toSafeNumber(reservation.reserved_points, 'releasedPoints'),
        alreadyReleased: true
      }
    }
    if (reservation.status !== 'pending_settlement') {
      throw new AppError(
        409,
        'reservation_not_pending_settlement',
        'Only a pending settlement can be written off.'
      )
    }
    await client.query(
      `UPDATE usage_reservations
       SET status = 'released', released_at = now(), release_reason = $2,
           settlement_error = COALESCE(settlement_error, 'admin_write_off'),
           settlement_next_attempt_at = NULL
       WHERE id = $1 AND status = 'pending_settlement'`,
      [reservation.id, `admin_write_off: ${reason}`.slice(0, 512)]
    )
    return {
      reservationId: reservation.id,
      status: 'released',
      releasedPoints: toSafeNumber(reservation.reserved_points, 'releasedPoints'),
      alreadyReleased: false
    }
  }

  async adminSettlePendingWithClient(
    client: DatabaseClient,
    input: {
      userId: string
      reservationId: string
      inputTokens: bigint
      cachedInputTokens: bigint
      outputTokens: bigint
      providerRequestId: string | null
      idempotencyKey: string
    }
  ): Promise<UsageSettlementResult> {
    const reservation = await this.lockReservation(client, input.reservationId, input.userId)
    if (reservation.status !== 'pending_settlement') {
      throw new AppError(
        409,
        'reservation_not_pending_settlement',
        'Only a pending settlement can be resolved manually.'
      )
    }
    return this.settleWithClient(client, {
      userId: input.userId,
      reservationId: input.reservationId,
      inputTokens: input.inputTokens,
      cachedInputTokens: input.cachedInputTokens,
      outputTokens: input.outputTokens,
      providerRequestId: input.providerRequestId ?? reservation.provider_request_id ?? null,
      providerCost: providerCostFromSnapshot(reservation.provider_cost_snapshot),
      idempotencyKey: input.idempotencyKey
    })
  }

  async releaseWithClient(
    client: DatabaseClient,
    input: UsageReleaseInput
  ): Promise<UsageReleaseResult> {
    await this.expireStaleReservationsWithClient(client, { userId: input.userId })
    const reservation = await this.lockReservation(client, input.reservationId, input.userId)
    if (reservation.status === 'settled') {
      throw new AppError(409, 'reservation_already_settled', 'The reservation was already settled.')
    }
    if (reservation.status === 'pending_settlement') {
      throw new AppError(
        409,
        'reservation_pending_settlement',
        'The model call completed and must be settled instead of released.'
      )
    }
    if (reservation.status === 'released') {
      return {
        reservationId: reservation.id,
        status: 'released',
        releasedPoints: toSafeNumber(reservation.reserved_points, 'releasedPoints'),
        alreadyReleased: true
      }
    }

    const reason = input.reason.trim()
    if (!reason) throw new AppError(400, 'release_reason_required', 'A release reason is required.')
    await client.query(
      `UPDATE usage_reservations
       SET status = 'released', released_at = now(), release_reason = $2
       WHERE id = $1 AND status IN ('reserved', 'in_flight')`,
      [reservation.id, reason.slice(0, 512)]
    )
    return {
      reservationId: reservation.id,
      status: 'released',
      releasedPoints: toSafeNumber(reservation.reserved_points, 'releasedPoints'),
      alreadyReleased: false
    }
  }

  async claimWithClient(
    client: DatabaseClient,
    input: { userId: string; reservationId: string }
  ): Promise<UsageReservationResult> {
    await this.expireStaleReservationsWithClient(client, { userId: input.userId })
    const reservation = await this.lockReservation(client, input.reservationId, input.userId)
    if (reservation.status !== 'reserved') {
      throw new AppError(
        409,
        'reservation_not_claimable',
        'The reservation is not available to start a call.'
      )
    }
    const claimed = await client.query(
      `UPDATE usage_reservations SET status = 'in_flight'
       WHERE id = $1 AND status = 'reserved'`,
      [reservation.id]
    )
    if (claimed.rowCount !== 1) {
      throw new AppError(
        409,
        'reservation_state_changed',
        'The reservation state changed; retry the request.'
      )
    }
    reservation.status = 'in_flight'
    return this.serializeReservation(client, reservation)
  }

  async expireStaleReservationsWithClient(
    client: DatabaseClient,
    input: { userId?: string } = {}
  ): Promise<{
    expiredCount: number
    expiredPoints: number
    reviewRequiredCount: number
    reviewRequiredPoints: number
  }> {
    const userFilter = input.userId ? 'AND user_id = $1' : ''
    const values = input.userId ? [input.userId] : []

    // A reservation that never started is safe to release. Once the upstream
    // call has started, however, an expired local reservation is not proof that
    // the call failed: the provider may have completed while the response or
    // local persistence failed. Keep those points held in a reviewable state.
    const released = await client.query<{ reserved_points: string }>(
      `WITH stale AS (
         SELECT id
         FROM usage_reservations
         WHERE status = 'reserved'
           AND expires_at <= now()
           ${userFilter}
         FOR UPDATE SKIP LOCKED
       )
       UPDATE usage_reservations reservation
       SET status = 'released',
           released_at = now(),
           release_reason = 'reservation_expired'
       FROM stale
       WHERE reservation.id = stale.id
       RETURNING reservation.reserved_points`,
      values
    )

    const reviewRequired = await client.query<{ reserved_points: string }>(
      `WITH stale AS (
         SELECT id
         FROM usage_reservations
         WHERE status = 'in_flight'
           AND expires_at <= now()
           ${userFilter}
         FOR UPDATE SKIP LOCKED
       )
       UPDATE usage_reservations reservation
       SET status = 'pending_settlement',
           settlement_error = 'in_flight_expired_without_usage',
           settlement_next_attempt_at = NULL,
           released_at = NULL,
           release_reason = NULL
       FROM stale
       WHERE reservation.id = stale.id
       RETURNING reservation.reserved_points`,
      values
    )

    const expiredPoints = released.rows.reduce(
      (total, row) => total + BigInt(row.reserved_points),
      0n
    )
    const reviewRequiredPoints = reviewRequired.rows.reduce(
      (total, row) => total + BigInt(row.reserved_points),
      0n
    )
    return {
      expiredCount: released.rowCount ?? released.rows.length,
      expiredPoints: toSafeNumber(expiredPoints, 'expiredPoints'),
      reviewRequiredCount: reviewRequired.rowCount ?? reviewRequired.rows.length,
      reviewRequiredPoints: toSafeNumber(reviewRequiredPoints, 'reviewRequiredPoints')
    }
  }

  private async findReservationByIdempotencyKey(
    client: DatabaseClient,
    userId: string,
    key: string
  ): Promise<StoredReservationRow | null> {
    const result = await client.query<StoredReservationRow>(
      `SELECT id, user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
              max_output_tokens, reserved_points, price_snapshot, status, project_id,
              session_id, case_id, call_id, framework_id, expires_at
       FROM usage_reservations WHERE user_id = $1 AND idempotency_key = $2`,
      [userId, key]
    )
    return result.rows[0] ?? null
  }

  private async lockReservation(
    client: DatabaseClient,
    reservationId: string,
    userId: string
  ): Promise<StoredReservationRow> {
    const result = await client.query<StoredReservationRow>(
      `SELECT id, user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
              max_output_tokens, reserved_points, price_snapshot, status, project_id,
              session_id, case_id, call_id, framework_id, expires_at,
              actual_input_tokens, actual_cached_input_tokens, actual_output_tokens,
              provider_request_id, provider_cost_snapshot, settlement_attempts,
              settlement_next_attempt_at
       FROM usage_reservations WHERE id = $1 FOR UPDATE`,
      [reservationId]
    )
    const row = result.rows[0]
    if (!row) throw new AppError(404, 'reservation_not_found', 'Usage reservation not found.')
    if (row.user_id !== userId) {
      throw new AppError(
        403,
        'reservation_user_mismatch',
        'The reservation belongs to a different user.'
      )
    }
    return row
  }

  private async getUsageForReservation(
    client: DatabaseClient,
    reservationId: string
  ): Promise<StoredUsageRow | null> {
    const result = await client.query<StoredUsageRow>(
      `SELECT u.id, u.model_key, u.input_tokens, u.cached_input_tokens, u.output_tokens,
              u.charged_points, u.trial_points_charged, u.trial_points_remaining_after,
              u.price_snapshot,
              (SELECT l.balance_after::text
               FROM credit_ledger l
               WHERE l.reference_type = 'usage'
                 AND l.reference_id = u.id::text
                 AND l.entry_type = 'usage_charge'
               LIMIT 1) AS balance_after
       FROM usage_records u WHERE u.reservation_id = $1`,
      [reservationId]
    )
    return result.rows[0] ?? null
  }

  private usageResultFromStoredRow(row: StoredUsageRow): UsageChargeResult {
    const snapshot = row.price_snapshot ?? {}
    const breakdown = calculateUsagePoints(
      {
        inputPointsPerMillion: snapshotInteger(snapshot, 'inputPointsPerMillion'),
        cachedInputPointsPerMillion: snapshotInteger(snapshot, 'cachedInputPointsPerMillion'),
        outputPointsPerMillion: snapshotInteger(snapshot, 'outputPointsPerMillion'),
        costMultiplierBps: snapshotInteger(snapshot, 'costMultiplierBps') || 10_000n
      },
      {
        inputTokens: BigInt(row.input_tokens),
        cachedInputTokens: BigInt(row.cached_input_tokens),
        outputTokens: BigInt(row.output_tokens)
      }
    )
    return {
      usageId: row.id,
      chargedPoints: toSafeNumber(row.charged_points, 'chargedPoints'),
      balanceAfter: toSafeNumber(row.balance_after ?? row.charged_points, 'balanceAfter'),
      breakdown: {
        inputPoints: toSafeNumber(breakdown.inputPoints, 'inputPoints'),
        cachedInputPoints: toSafeNumber(breakdown.cachedInputPoints, 'cachedInputPoints'),
        outputPoints: toSafeNumber(breakdown.outputPoints, 'outputPoints')
      },
      trialPointsCharged: toSafeNumber(row.trial_points_charged, 'trialPointsCharged'),
      trialPointsRemaining:
        row.trial_points_remaining_after === null
          ? null
          : toSafeNumber(row.trial_points_remaining_after, 'trialPointsRemaining'),
      modelKey: row.model_key
    }
  }

  private async serializeReservation(
    client: DatabaseClient,
    row: StoredReservationRow
  ): Promise<UsageReservationResult> {
    const accountResult = await client.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [row.user_id]
    )
    const balance = BigInt(accountResult.rows[0]?.balance ?? '0')
    const reservedPointsTotal = await getReservedPoints(client, row.user_id)
    const availableBalance = balance > reservedPointsTotal ? balance - reservedPointsTotal : 0n
    return {
      reservationId: row.id,
      status: row.status,
      modelKey: row.model_key,
      reservedPoints: toSafeNumber(row.reserved_points, 'reservedPoints'),
      reservedTokens: {
        inputTokens: toSafeNumber(row.max_input_tokens, 'maxInputTokens'),
        cachedInputTokens: toSafeNumber(row.max_cached_input_tokens, 'maxCachedInputTokens'),
        outputTokens: toSafeNumber(row.max_output_tokens, 'maxOutputTokens')
      },
      balance: toSafeNumber(balance, 'balance'),
      reservedPointsTotal: toSafeNumber(reservedPointsTotal, 'reservedPointsTotal'),
      availableBalance: toSafeNumber(availableBalance, 'availableBalance'),
      expiresAt: row.expires_at,
      priceSnapshot: row.price_snapshot,
      attribution: attributionFromRow(row)
    }
  }

  private async insertProviderCost(
    client: DatabaseClient,
    reservation: StoredReservationRow,
    usageId: string,
    cost: ProviderCostInput
  ): Promise<void> {
    await client.query(
      `INSERT INTO cost_events (
         provider, provider_event_id, event_type, cost_micros, currency, user_id,
         usage_id, reservation_id, model_key, project_id, session_id, case_id,
         call_id, framework_id, metadata, occurred_at
       ) VALUES (
         $1, $2, 'provider_usage', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb,
         COALESCE($15, now())
       )
       ON CONFLICT DO NOTHING`,
      [
        cost.provider,
        cost.providerEventId ?? null,
        cost.costMicros.toString(),
        cost.currency,
        reservation.user_id,
        usageId,
        reservation.id,
        reservation.model_key,
        reservation.project_id,
        reservation.session_id,
        reservation.case_id,
        reservation.call_id,
        reservation.framework_id,
        JSON.stringify({ source: 'model-gateway-settlement' }),
        cost.occurredAt ?? null
      ]
    )
  }
}

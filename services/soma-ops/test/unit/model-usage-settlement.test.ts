import type pg from 'pg'
import { describe, expect, it, vi } from 'vitest'

import type { DatabaseClient } from '../../src/db/transaction.js'
import type { CreditService, UsageChargeResult } from '../../src/services/credit-service.js'
import { ModelUsageService } from '../../src/services/model-usage-service.js'
import { createTestConfig } from '../support/test-app.js'

const userId = 'eb981b50-535b-40fd-ad39-e685226e8694'
const reservationId = '3ff1003e-6adf-4559-902c-d3b17f40796e'

describe('ModelUsageService pending settlement', () => {
  it('reads recorded usage when locking a pending reservation and settles it idempotently', async () => {
    let reservationSelect = ''
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('WITH stale')) {
          return { rows: [], rowCount: 0 }
        }
        if (sql.includes('FROM usage_reservations WHERE id = $1 FOR UPDATE')) {
          reservationSelect = sql
          return {
            rows: [
              {
                id: reservationId,
                user_id: userId,
                model_price_id: 'b36f17ce-5333-4e1a-bd50-1bed221b820a',
                model_key: 'deepseek-chat',
                max_input_tokens: '1000',
                max_cached_input_tokens: '1000',
                max_output_tokens: '200',
                reserved_points: '80',
                price_snapshot: {
                  inputPointsPerMillion: '1000000',
                  cachedInputPointsPerMillion: '0',
                  outputPointsPerMillion: '0',
                  costMultiplierBps: '10000'
                },
                status: 'pending_settlement',
                project_id: null,
                session_id: null,
                case_id: null,
                call_id: 'call-1',
                framework_id: null,
                expires_at: new Date('2026-11-05T12:00:00.000Z'),
                actual_input_tokens: '40',
                actual_cached_input_tokens: '0',
                actual_output_tokens: '0',
                provider_request_id: 'provider-request-1',
                provider_cost_snapshot: null,
                settlement_attempts: 1,
                settlement_next_attempt_at: new Date('2026-11-05T11:00:00.000Z')
              }
            ],
            rowCount: 1
          }
        }
        if (sql.includes("SET status = 'settled'")) {
          return { rows: [], rowCount: 1 }
        }
        throw new Error(`Unexpected query: ${sql}`)
      })
    } as unknown as DatabaseClient

    const chargeResult: UsageChargeResult = {
      usageId: 'usage-1',
      chargedPoints: 40,
      balanceAfter: 60,
      breakdown: { inputPoints: 40, cachedInputPoints: 0, outputPoints: 0 },
      trialPointsCharged: 0,
      trialPointsRemaining: null,
      modelKey: 'deepseek-chat'
    }
    const chargeUsageWithClient = vi.fn(async () => chargeResult)
    const service = new ModelUsageService(
      createTestConfig(),
      { chargeUsageWithClient } as unknown as CreditService,
      {} as pg.Pool
    )

    await expect(
      service.settleWithClient(client, {
        userId,
        reservationId,
        inputTokens: 40n,
        cachedInputTokens: 0n,
        outputTokens: 0n,
        providerRequestId: 'provider-request-1',
        idempotencyKey: `retry:${reservationId}`
      })
    ).resolves.toMatchObject({ status: 'settled', releasedPoints: 40 })

    expect(reservationSelect).toContain('actual_input_tokens')
    expect(reservationSelect).toContain('actual_cached_input_tokens')
    expect(reservationSelect).toContain('actual_output_tokens')
    expect(chargeUsageWithClient).toHaveBeenCalledWith(
      client,
      expect.objectContaining({
        userId,
        reservationId,
        modelPriceId: 'b36f17ce-5333-4e1a-bd50-1bed221b820a',
        priceSnapshot: expect.objectContaining({ inputPointsPerMillion: '1000000' })
      })
    )
  })

  it('releases pending reservations that never received usage after the grace period', async () => {
    const query = vi.fn(async () => ({
      rows: [{ reserved_points: '80' }, { reserved_points: '20' }],
      rowCount: 2
    }))
    const service = new ModelUsageService(
      createTestConfig(),
      {} as unknown as CreditService,
      { query } as unknown as pg.Pool
    )

    await expect(service.releaseOrphanedPendingSettlements()).resolves.toEqual({
      released: 2,
      releasedPoints: 100
    })

    const [sql, values] = query.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toContain("status = 'pending_settlement'")
    expect(sql).toContain('actual_input_tokens IS NULL')
    expect(sql).toContain("release_reason = 'orphaned_pending_settlement_without_usage'")
    expect(values).toEqual([600, 20])
  })

  it('reports pending settlements that exhausted their retry window', async () => {
    const oldestPendingAt = new Date('2026-11-05T11:00:00.000Z')
    const oldestStuckAt = new Date('2026-11-05T12:00:00.000Z')
    const query = vi.fn(async () => ({
      rows: [
        {
          pending: '4',
          stuck: '2',
          max_attempts: 7,
          oldest_pending_at: oldestPendingAt,
          oldest_stuck_at: oldestStuckAt
        }
      ],
      rowCount: 1
    }))
    const service = new ModelUsageService(
      createTestConfig(),
      {} as unknown as CreditService,
      { query } as unknown as pg.Pool
    )

    await expect(service.pendingSettlementBacklog()).resolves.toEqual({
      pending: 4,
      stuck: 2,
      maxAttempts: 7,
      oldestPendingAt,
      oldestStuckAt
    })

    const [sql, values] = query.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toContain("status = 'pending_settlement'")
    expect(sql).toContain('settlement_attempts >= $1')
    expect(values).toEqual([5])
  })
})

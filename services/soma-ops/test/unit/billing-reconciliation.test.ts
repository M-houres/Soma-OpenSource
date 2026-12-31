import type pg from 'pg'
import { describe, expect, it, vi } from 'vitest'

import {
  BillingReconciliationService,
  reconciliationDateInTimeZone,
  reconciliationStatusFor,
  type BillingReconciliationFinding
} from '../../src/services/billing-reconciliation-service.js'
import type { OpsAlertEvent } from '../../src/monitoring/ops-alerting.js'

function createPool(options: { accountMismatch?: number; missingProviderCost?: number } = {}) {
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql.includes('INSERT INTO billing_reconciliation_runs')) {
      return {
        rows: [
          {
            id: 'reconciliation-run-1',
            reconciliation_date: values[0],
            timezone: values[1],
            trigger: values[2],
            status: values[3],
            summary: JSON.parse(String(values[4])),
            findings: JSON.parse(String(values[5])),
            checked_at: new Date('2026-11-11T16:15:00.000Z')
          }
        ],
        rowCount: 1
      }
    }
    if (sql.includes('ledger_sum') && sql.includes('account.balance <>')) {
      return {
        rows: [
          {
            mismatch_count: String(options.accountMismatch ?? 0),
            delta_points: String(options.accountMismatch ?? 0)
          }
        ],
        rowCount: 1
      }
    }
    if (sql.includes('ledger.charged_points') || sql.includes('refund.reversed_points')) {
      return { rows: [{ mismatch_count: '0', delta_points: '0' }], rowCount: 1 }
    }
    if (sql.includes('order_row.points_granted')) {
      return { rows: [{ mismatch_count: '0', delta_points: '0' }], rowCount: 1 }
    }
    if (sql.includes('refunds.outstanding_points')) {
      return { rows: [{ mismatch_count: '0', delta_points: '0' }], rowCount: 1 }
    }
    if (sql.includes("status = 'pending_settlement'")) {
      return { rows: [{ mismatch_count: '0', delta_points: '0' }], rowCount: 1 }
    }
    if (sql.includes('cost_events') && sql.includes('NOT EXISTS')) {
      return {
        rows: [{ mismatch_count: String(options.missingProviderCost ?? 0) }],
        rowCount: 1
      }
    }
    if (sql.includes('gross_cash_cents')) {
      return {
        rows: [
          {
            usage_calls: '4',
            charged_points: '120',
            trial_points_charged: '20',
            provider_cost_micros: '30000',
            gross_cash_cents: '100',
            refund_cents: '0'
          }
        ],
        rowCount: 1
      }
    }
    if (sql.includes('WHERE balance < 0')) {
      return { rows: [{ mismatch_count: '0', delta_points: '0' }], rowCount: 1 }
    }
    if (sql.includes('reservation.status')) {
      return { rows: [{ mismatch_count: '0' }], rowCount: 1 }
    }
    throw new Error(`Unexpected reconciliation query: ${sql}`)
  })
  return { query } as unknown as pg.Pool
}

const alert = vi.fn(async (_event: OpsAlertEvent) => ({
  eventId: 'event-1',
  delivered: true,
  anyDelivered: true,
  allDelivered: true,
  deliveries: []
}))

describe('billing reconciliation', () => {
  it('uses the Shanghai calendar date at the UTC day boundary', () => {
    expect(reconciliationDateInTimeZone(new Date('2026-11-10T15:59:59.000Z'))).toBe('2026-11-10')
    expect(reconciliationDateInTimeZone(new Date('2026-11-10T16:00:00.000Z'))).toBe('2026-11-11')
  })

  it('treats one point of account-ledger drift as critical and alerts', async () => {
    alert.mockClear()
    const service = new BillingReconciliationService(createPool({ accountMismatch: 1 }), {
      alert,
      now: () => new Date('2026-11-11T16:15:00.000Z')
    })

    const run = await service.run({ date: '2026-11-11', trigger: 'manual' })

    expect(run.status).toBe('critical')
    expect(run.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'account_ledger_balance',
          severity: 'critical',
          count: 1,
          deltaPoints: 1
        })
      ])
    )
    expect(alert).toHaveBeenCalledTimes(1)
    expect(alert.mock.calls[0]?.[0]).toMatchObject({
      incidentId: 'soma-ops-billing-reconciliation',
      event: 'firing',
      severity: 'critical'
    })
  })

  it('emits recovery after a critical discrepancy clears', async () => {
    alert.mockClear()
    let accountMismatch = 1
    const basePool = createPool()
    const query = vi.fn(async (sql: string, values: unknown[] = []) => {
      if (sql.includes('ledger_sum') && sql.includes('account.balance <>')) {
        return {
          rows: [
            {
              mismatch_count: String(accountMismatch),
              delta_points: String(accountMismatch)
            }
          ],
          rowCount: 1
        }
      }
      return (basePool.query as unknown as (sql: string, values: unknown[]) => Promise<unknown>)(
        sql,
        values
      )
    })
    const service = new BillingReconciliationService({ query } as unknown as pg.Pool, { alert })

    await service.run({ date: '2026-11-11', trigger: 'manual' })
    accountMismatch = 0
    const recovered = await service.run({ date: '2026-11-11', trigger: 'manual' })

    expect(recovered.status).toBe('healthy')
    expect(alert.mock.calls.at(-1)?.[0]).toMatchObject({
      incidentId: 'soma-ops-billing-reconciliation',
      event: 'recovered'
    })
  })

  it('keeps missing provider cost coverage as a warning, not a critical money mismatch', async () => {
    const service = new BillingReconciliationService(createPool({ missingProviderCost: 2 }), {
      now: () => new Date('2026-11-11T16:15:00.000Z')
    })

    const run = await service.run({ date: '2026-11-11', trigger: 'scheduled', notify: false })

    expect(run.status).toBe('warning')
    expect(run.findings).toContainEqual(
      expect.objectContaining({ id: 'usage_missing_provider_cost', count: 2 })
    )
  })

  it('classifies findings deterministically', () => {
    const warning: BillingReconciliationFinding = {
      id: 'warning',
      severity: 'warning',
      title: 'warning',
      message: 'warning',
      count: 1,
      deltaPoints: null
    }
    const critical: BillingReconciliationFinding = { ...warning, severity: 'critical' }

    expect(reconciliationStatusFor([])).toBe('healthy')
    expect(reconciliationStatusFor([warning])).toBe('warning')
    expect(reconciliationStatusFor([warning, critical])).toBe('critical')
  })
})

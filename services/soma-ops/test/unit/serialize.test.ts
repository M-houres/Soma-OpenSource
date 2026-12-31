import { describe, expect, it } from 'vitest'
import {
  serializedModelPrice,
  serializedPackage,
  serializedUserLedgerRow
} from '../../src/lib/serialize.js'

const ledgerRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'ledger-1',
  entry_type: 'usage_charge',
  amount: '-12',
  balance_after: '988',
  reference_type: 'usage',
  reference_id: 'usage-1',
  description: 'Model usage',
  created_at: '2026-10-23T00:00:00.000Z',
  ...overrides
})

describe('user ledger serialization', () => {
  it('keeps the usage reference needed for exact wallet reconciliation', () => {
    expect(serializedUserLedgerRow(ledgerRow())).toMatchObject({
      referenceType: 'usage',
      referenceId: 'usage-1'
    })
  })

  it('does not expose internal administrator adjustment references', () => {
    expect(
      serializedUserLedgerRow(
        ledgerRow({
          entry_type: 'admin_adjustment',
          reference_type: 'admin_adjustment',
          reference_id: 'admin-user-id:idempotency-key'
        })
      )
    ).toMatchObject({
      referenceType: 'admin_adjustment',
      referenceId: null
    })
  })

  it('fails closed for unknown reference types', () => {
    expect(
      serializedUserLedgerRow(
        ledgerRow({ reference_type: 'internal_unknown', reference_id: 'internal-id' })
      )
    ).toMatchObject({
      referenceType: 'internal_unknown',
      referenceId: null
    })
  })
})

describe('model price serialization', () => {
  const modelPriceRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'price-1',
    model_key: 'deepseek-flash',
    display_name: 'DeepSeek Flash',
    input_points_per_million: '2007',
    cached_input_points_per_million: '40',
    output_points_per_million: '8026',
    provider_input_cost_micros_per_million: '3000000',
    provider_cached_input_cost_micros_per_million: '60000',
    provider_output_cost_micros_per_million: '12000000',
    cost_multiplier_bps: 30000,
    is_active: true,
    effective_at: new Date(Date.now() - 60_000).toISOString(),
    metadata: {},
    ...overrides
  })

  it('shows the point rates users are actually charged after the multiplier', () => {
    expect(serializedModelPrice(modelPriceRow())).toMatchObject({
      inputPointsPerMillion: 2007,
      cachedInputPointsPerMillion: 40,
      outputPointsPerMillion: 8026,
      appliedInputPointsPerMillion: 6021,
      appliedCachedInputPointsPerMillion: 120,
      appliedOutputPointsPerMillion: 24078,
      effectiveState: 'live'
    })
  })

  it('surfaces disabled and scheduled prices instead of treating them as live', () => {
    expect(serializedModelPrice(modelPriceRow({ is_active: false }))).toMatchObject({
      effectiveState: 'disabled'
    })
    expect(
      serializedModelPrice(
        modelPriceRow({ effective_at: new Date(Date.now() + 86_400_000).toISOString() })
      )
    ).toMatchObject({ effectiveState: 'scheduled' })
  })
})

describe('credit package serialization', () => {
  const packageRow = (metadata: unknown): Record<string, unknown> => ({
    id: 'package-1',
    code: 'SOMA_CREDITS_29000',
    name: '29,000 点',
    description: null,
    price_cents: '2900',
    currency: 'CNY',
    points: '29000',
    is_active: true,
    sort_order: 10,
    metadata
  })

  it('surfaces whether the package can actually be sold', () => {
    expect(serializedPackage(packageRow({ paidSalesEnabled: true }))).toMatchObject({
      paidSalesEnabled: true
    })
    expect(serializedPackage(packageRow({ paidSalesEnabled: false }))).toMatchObject({
      paidSalesEnabled: false
    })
    expect(serializedPackage(packageRow({}))).toMatchObject({ paidSalesEnabled: false })
  })
})

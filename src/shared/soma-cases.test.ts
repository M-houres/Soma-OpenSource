import { describe, expect, it } from 'vitest'

import { somaCaseRequiresCommerceEntitlement } from './soma-cases'

describe('Soma case commercial boundary', () => {
  it('does not require a paid entitlement for a customer-owned local case', () => {
    const entry = { pricingEligibility: 'not-for-sale' as const }

    expect(somaCaseRequiresCommerceEntitlement(entry)).toBe(false)
  })

  it('requires a paid entitlement only for paid catalog products', () => {
    expect(somaCaseRequiresCommerceEntitlement({ pricingEligibility: 'free' })).toBe(false)
    expect(somaCaseRequiresCommerceEntitlement({ pricingEligibility: 'paid-eligible' })).toBe(true)
  })
})

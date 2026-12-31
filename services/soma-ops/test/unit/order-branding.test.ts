import { describe, expect, it } from 'vitest'
import { creditPackageOrderDescription } from '../../src/services/order-service.js'

describe('payment order branding', () => {
  it('uses the public Soma brand in the WeChat Pay order description', () => {
    expect(creditPackageOrderDescription('29,000 点')).toBe('Soma 点数 - 29,000 点')
  })
})

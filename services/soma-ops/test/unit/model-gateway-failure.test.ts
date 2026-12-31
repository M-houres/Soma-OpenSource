import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/lib/errors.js'
import {
  retainModelGatewayRateLimit,
  selectModelGatewayFailure
} from '../../src/lib/model-gateway-failure.js'

const rateLimit = (retryAfterSeconds: number): AppError =>
  new AppError(429, 'model_upstream_rate_limited', 'Retry shortly.', { retryAfterSeconds })

describe('model gateway failure selection', () => {
  it('keeps the soonest retry hint across multiple rate-limited upstreams', () => {
    const later = rateLimit(45)
    const sooner = rateLimit(8)

    expect(retainModelGatewayRateLimit(later, sooner)).toBe(sooner)
    expect(retainModelGatewayRateLimit(sooner, later)).toBe(sooner)
  })

  it('prefers a known local-capacity failure over a downstream 502', () => {
    const limited = rateLimit(8)
    const downstream = new AppError(502, 'upstream_error', 'The upstream model request failed.')

    expect(selectModelGatewayFailure(downstream, limited)).toBe(limited)
    expect(selectModelGatewayFailure(downstream, undefined)).toBe(downstream)
    expect(selectModelGatewayFailure(null, undefined)).toBeUndefined()
  })
})

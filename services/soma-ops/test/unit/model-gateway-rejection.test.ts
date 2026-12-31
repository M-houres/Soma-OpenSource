import { describe, expect, it } from 'vitest'

import { classifyUpstreamRejection } from '../../src/services/model-gateway-service.js'

describe('classifyUpstreamRejection', () => {
  it('keeps a provider context-overflow 400 intact', () => {
    const rejection = classifyUpstreamRejection(400, 'req-overflow', {
      error: {
        message:
          "This model's maximum context length is 65536 tokens. However, you requested 190000 tokens.",
        type: 'invalid_request_error',
        code: 'context_length_exceeded'
      }
    })

    expect(rejection).toMatchObject({
      status: 400,
      code: 'upstream_invalid_request',
      upstreamRequestId: 'req-overflow',
      upstreamErrorCode: 'context_length_exceeded'
    })
    expect(rejection.message).toContain('maximum context length')
    expect(rejection.message).toContain('context_length_exceeded')
  })

  it('classifies 413 as a request-too-large rejection', () => {
    const rejection = classifyUpstreamRejection(413, null, {
      error: { message: 'Request Entity Too Large' }
    })

    expect(rejection.status).toBe(413)
    expect(rejection.code).toBe('upstream_request_too_large')
    expect(rejection.message).toContain('Request Entity Too Large')
  })

  it('classifies other non-retryable 4xx without inventing a provider message', () => {
    const rejection = classifyUpstreamRejection(422, null, null)

    expect(rejection.status).toBe(422)
    expect(rejection.code).toBe('upstream_invalid_request')
    expect(rejection.message).toBe('The upstream model rejected the request with HTTP status 422.')
    expect(rejection.upstreamMessage).toBeNull()
  })

  it('bounds and normalizes the provider message', () => {
    const rejection = classifyUpstreamRejection(400, null, {
      message: `  ${'x'.repeat(3_000)}\n\nsecond   line  `
    })

    expect(rejection.upstreamMessage?.length).toBe(2_003)
    expect(rejection.upstreamMessage).not.toContain('\n')
    expect(rejection.upstreamMessage?.endsWith('...')).toBe(true)
  })

  it('ignores an unsafe provider error code', () => {
    const rejection = classifyUpstreamRejection(400, null, {
      error: { code: 'bad code with spaces', message: 'nope' }
    })

    expect(rejection.upstreamErrorCode).toBeNull()
  })
})

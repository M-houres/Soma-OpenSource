import { describe, expect, it } from 'vitest'

import { describeAcpError, extractAcpErrorDetail } from './acp-error-detail'

describe('ACP error detail extraction', () => {
  it('surfaces the SDK data.details when the JSON-RPC message is only Internal error', () => {
    const error = Object.assign(new Error('Internal error'), {
      code: -32603,
      data: { details: 'Chat Completions HTTP 502' }
    })

    expect(extractAcpErrorDetail(error)).toBe('Chat Completions HTTP 502')
    expect(describeAcpError(error)).toBe('Chat Completions HTTP 502')
  })

  it('unwraps a generic transport-prefixed Internal error', () => {
    const error = Object.assign(new Error('RequestError: Internal error'), {
      data: { details: 'Timed out waiting for MCP servers: open-science-skills' }
    })

    expect(describeAcpError(error)).toBe('Timed out waiting for MCP servers: open-science-skills')
  })

  it('keeps a specific top-level message authoritative', () => {
    const error = Object.assign(new Error('Agent session already exists'), {
      data: { details: 'secondary diagnostic' }
    })

    expect(describeAcpError(error)).toBe('Agent session already exists')
  })

  it('accepts structured nested messages and bounds oversized details', () => {
    const structured = Object.assign(new Error('Internal error'), {
      data: { error: { message: 'The model service is unavailable' } }
    })
    expect(describeAcpError(structured)).toBe('The model service is unavailable')

    const oversized = Object.assign(new Error('Internal error'), {
      data: { details: 'x'.repeat(900) }
    })
    expect(describeAcpError(oversized)).toHaveLength(601)
    expect(describeAcpError(oversized).endsWith('…')).toBe(true)
  })

  it('leaves unrelated or empty errors unchanged', () => {
    expect(describeAcpError(new Error('Permission denied'))).toBe('Permission denied')
    expect(describeAcpError(Object.assign(new Error('Internal error'), { data: {} }))).toBe(
      'Internal error'
    )
  })
})

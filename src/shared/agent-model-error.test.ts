import { describe, expect, it } from 'vitest'

import { parseAgentModelTransportFailure } from './agent-model-error'

describe('Soma Agent model transport error parsing', () => {
  it.each([
    ['Chat Completions HTTP 502', 'Chat Completions', 'http', 502],
    ['Responses HTTP 401', 'Responses', 'http', 401],
    ['Messages HTTP 429', 'Messages', 'http', 429]
  ] as const)('parses %s', (message, protocol, kind, status) => {
    expect(parseAgentModelTransportFailure(message)).toEqual({
      protocol,
      kind,
      status
    })
  })

  it('finds the bounded adapter error inside a transport wrapper', () => {
    expect(
      parseAgentModelTransportFailure(
        "Error invoking remote method 'acp:send-prompt': Internal error: Chat Completions HTTP 502"
      )
    ).toEqual({ protocol: 'Chat Completions', kind: 'http', status: 502 })
  })

  it('parses network, protocol and response-limit adapter failures', () => {
    expect(parseAgentModelTransportFailure('Chat Completions network error')).toEqual({
      protocol: 'Chat Completions',
      kind: 'network'
    })
    expect(parseAgentModelTransportFailure('Responses protocol error')).toEqual({
      protocol: 'Responses',
      kind: 'protocol'
    })
    expect(parseAgentModelTransportFailure('Messages limit error')).toEqual({
      protocol: 'Messages',
      kind: 'limit'
    })
  })

  it('does not guess from arbitrary prose', () => {
    expect(parseAgentModelTransportFailure('Internal error')).toBeUndefined()
    expect(parseAgentModelTransportFailure('HTTP 502 Bad Gateway')).toBeUndefined()
    expect(parseAgentModelTransportFailure('Chat Completions was unavailable')).toBeUndefined()
    // A 2xx is never an HTTP failure: protocol/stream failures use the coded error form instead.
    expect(parseAgentModelTransportFailure('Chat Completions HTTP 200')).toBeUndefined()
  })
})

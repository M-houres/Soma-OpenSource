import { describe, expect, it } from 'vitest'

import {
  describePromptError,
  isProviderPromptError,
  isOpenCodeSessionServiceFailure
} from './prompt-error'
import {
  isReportableRunFailure,
  MCP_SERVER_STARTUP_TIMEOUT_MESSAGE,
  REASONING_HISTORY_REJECTED_MESSAGE
} from '../../shared/run-error-classification'
import {
  MODEL_HTTP_DESTINATION_NOT_ALLOWED,
  MODEL_HTTP_DESTINATION_NOT_ALLOWED_MESSAGE
} from '../../shared/application-command-contract'
import { createChatCompletionsModel } from '../../../packages/agent-harness/src/chat-completions'
import { createMessagesModel } from '../../../packages/agent-harness/src/messages'
import { createResponsesModel } from '../../../packages/agent-harness/src/responses'
import type { ModelRequest } from '../../../packages/agent-harness/src/session-types'

// Builds an ACP RequestError-shaped value: an Error carrying the JSON-RPC code + data the agent attaches.
const agentError = (
  message: string,
  data: Record<string, unknown> = { service: 'session', errorName: 'APIError' },
  code = -32603
): Error => Object.assign(new Error(message), { code, data, name: 'RequestError' })

describe('describePromptError', () => {
  it('rewords a provider JSON resource_not_found into an actionable message with the model name', () => {
    const error = agentError(
      'Internal error: Not Found: {"error":{"message":"The requested resource was not found","type":"resource_not_found_error"}}'
    )

    const text = describePromptError(error, { model: 'example-model' })

    expect(text).toContain('model "example-model"')
    expect(text).toContain('Settings → Model')
    // Surfaces the provider's own human message, not the raw JSON blob.
    expect(text).toContain('The requested resource was not found')
    expect(text).not.toContain('{')
  })

  it('handles a text-only (non-JSON) provider not-found and strips the wrapper prefixes', () => {
    const error = agentError('Internal error: Not Found: the requested model is unavailable')

    const text = describePromptError(error, { model: 'example-model' })

    expect(text).toContain('model "example-model"')
    // The provider's own message is surfaced verbatim (in whatever language it sent); only the
    // `Internal error:` and `Not Found:` wrapper prefixes are stripped from it.
    expect(text).toContain('the requested model is unavailable')
    expect(text).not.toMatch(/internal error:/i)
    expect(text).not.toMatch(/not found:/i)
  })

  it('extracts the provider message when the JSON payload has trailing text', () => {
    const error = agentError(
      'Internal error: Not Found: {"error":{"message":"The requested resource was not found","type":"resource_not_found_error"}} (request id: req-abc-123)'
    )

    const text = describePromptError(error, { model: 'example-model' })

    expect(text).toContain('The requested resource was not found')
    // Neither the raw JSON blob nor the trailing request id leaks into the surfaced text.
    expect(text).not.toContain('{')
    expect(text).not.toContain('request id')
  })

  it('passes through a benign "not found" API error that is not a resource lookup', () => {
    const error = agentError(
      'Internal error: Overloaded: rate limit config not found, using default'
    )

    expect(describePromptError(error, { model: 'example-model' })).toBe(
      'Internal error: Overloaded: rate limit config not found, using default'
    )
  })

  it('omits the model clause when no model is known', () => {
    const error = agentError('Internal error: Not Found: model missing')

    const text = describePromptError(error)

    expect(text).toContain('could not find the requested resource.')
    expect(text).not.toContain('for model')
  })

  it('passes through an unrelated API error unchanged', () => {
    const error = agentError('Internal error: Overloaded: service is busy')

    expect(describePromptError(error, { model: 'example-model' })).toBe(
      'Internal error: Overloaded: service is busy'
    )
  })

  it('drops the redundant Claude 4xx envelope around the gateway preserved rejection', () => {
    const error = agentError(
      'Internal error: API Error: 400 The upstream model rejected the request with HTTP status 400 (invalid_request_error): prompt is too long',
      { errorKind: 'unknown' }
    )

    expect(describePromptError(error)).toBe(
      'The upstream model rejected the request with HTTP status 400 (invalid_request_error): prompt is too long'
    )
  })

  it('keeps an ordinary Claude 4xx provider message unchanged', () => {
    const error = agentError(
      'Internal error: API Error: 400 Authentication Fails, Your api key: ****e52d is invalid',
      { errorKind: 'unknown' }
    )

    expect(describePromptError(error)).toBe(
      'Internal error: API Error: 400 Authentication Fails, Your api key: ****e52d is invalid'
    )
  })

  it('turns a reasoning-history replay rejection into an actionable Resume message', () => {
    const error = agentError(
      'Internal error: API Error: 400 The upstream model rejected the request with HTTP status 400 (invalid_request_error): The `reasoning_content` in the thinking mode must be passed back to the API.',
      { errorKind: 'unknown' }
    )

    expect(describePromptError(error)).toBe(REASONING_HISTORY_REJECTED_MESSAGE)
  })

  it('does not treat an ACP protocol not-found (no APIError tag) as a model problem', () => {
    // A plain session-not-found with no upstream signal must stay verbatim (the resume path owns it).
    const error = Object.assign(new Error('Resource not found'), { code: -32002 })

    expect(describePromptError(error)).toBe('Resource not found')
  })

  it('does not reword a -32002 protocol not-found even when it carries a JSON body', () => {
    // A parseable JSON body must not, on its own, promote a protocol not-found into a model problem.
    const error = Object.assign(new Error('Not Found: {"error":{"message":"session gone"}}'), {
      code: -32002
    })

    expect(describePromptError(error)).toBe('Not Found: {"error":{"message":"session gone"}}')
  })

  it('rewords a resource_not_found even without the APIError tag when the type is present', () => {
    const error = agentError(
      'Internal error: Not Found: {"error":{"message":"unknown model","type":"resource_not_found_error"}}',
      {}
    )

    expect(describePromptError(error)).toContain('could not find the requested resource')
  })

  it('accepts a plain string error', () => {
    expect(describePromptError('boom')).toBe('boom')
  })

  it('turns a revoked model HTTP destination into an actionable Settings message', () => {
    expect(
      describePromptError(
        agentError(
          `Internal error: API Error: 403 {"error":{"type":"permission_error","code":"${MODEL_HTTP_DESTINATION_NOT_ALLOWED}","message":"The model HTTP address is not on the allowlist."}}`
        )
      )
    ).toBe(MODEL_HTTP_DESTINATION_NOT_ALLOWED_MESSAGE)
    expect(
      describePromptError(
        agentError('Internal error: API Error: 502 The model HTTP address is not on the allowlist.')
      )
    ).toBe(MODEL_HTTP_DESTINATION_NOT_ALLOWED_MESSAGE)
  })

  it('surfaces ACP data.details and localizes a Soma Agent provider 502', () => {
    const error = agentError('Internal error', { details: 'Chat Completions HTTP 502' })

    expect(describePromptError(error, { model: 'deepseek-flash' })).toBe(
      'The model provider is temporarily unavailable (HTTP 502). Please try again in a moment.'
    )
  })

  it('maps provider 413, quota, network and protocol failures without exposing generic internals', () => {
    expect(
      describePromptError(agentError('Internal error', { details: 'Chat Completions HTTP 413' }))
    ).toContain('The request is too large for the model provider (HTTP 413)')
    expect(
      describePromptError(agentError('Internal error', { details: 'Chat Completions HTTP 402' }))
    ).toBe('The credit balance is insufficient.')
    expect(
      describePromptError(agentError('Internal error', { details: 'Responses HTTP 401' }))
    ).toBe(
      'The model provider rejected the request (HTTP 401). Check the model credentials or settings, then retry.'
    )
    expect(
      describePromptError(
        agentError('Internal error', { details: 'Chat Completions network error' })
      )
    ).toContain('Could not connect to the model provider')
    expect(
      describePromptError(agentError('Internal error', { details: 'Messages protocol error' }))
    ).toBe('The model request failed. Try again.')
  })

  it('explains MCP startup timeouts and preserves unknown ACP details', () => {
    expect(
      describePromptError(
        agentError('Internal error', {
          details: 'Timed out waiting for MCP servers: open-science-skills, open-science-plan'
        })
      )
    ).toBe(MCP_SERVER_STARTUP_TIMEOUT_MESSAGE)
    expect(
      describePromptError(agentError('Internal error', { details: 'database migration failed' }))
    ).toBe('database migration failed')
  })
})

describe('isProviderPromptError', () => {
  it.each([
    [-32603, 'serverOverloaded', true],
    [-32002, 'serverOverloaded', false],
    [-32603, 'internalServerError', false],
    [-32603, undefined, false]
  ] as const)('classifies Codex code %s with detail %s structurally', (code, detail, expected) => {
    const error = Object.assign(
      new Error('Selected model is at capacity. Please try a different model.'),
      {
        code,
        data: { codexErrorInfo: detail },
        name: 'RequestError'
      }
    )
    expect(isProviderPromptError(error)).toBe(expected)
  })

  it('flags an upstream APIError (auth/rate/quota/5xx all share this tag)', () => {
    expect(isProviderPromptError(agentError('Invalid API key'))).toBe(true)
    expect(isProviderPromptError(agentError('429 Too Many Requests'))).toBe(true)
    expect(isProviderPromptError(agentError('Internal error: Overloaded: service is busy'))).toBe(
      true
    )
  })

  it('flags a provider-relayed failure tagged with errorKind "provider-error"', () => {
    const error = Object.assign(new Error('Internal error'), {
      code: -32603,
      data: { errorKind: 'provider-error' },
      name: 'RequestError'
    })

    expect(isProviderPromptError(error)).toBe(true)
  })

  it('flags a Soma Agent protocol-adapter HTTP failure carried in ACP data.details', () => {
    expect(
      isProviderPromptError(agentError('Internal error', { details: 'Chat Completions HTTP 502' }))
    ).toBe(true)
    expect(
      isProviderPromptError(agentError('Internal error', { details: 'Responses network error' }))
    ).toBe(true)
  })

  it('keeps MCP startup and unknown ACP failures outside provider ownership', () => {
    expect(
      isProviderPromptError(
        agentError('Internal error', {
          details: 'Timed out waiting for MCP servers: open-science-skills'
        })
      )
    ).toBe(false)
    expect(
      isProviderPromptError(agentError('Internal error', { details: 'database migration failed' }))
    ).toBe(false)
  })

  it.each([400, 401, 422, 499])(
    'flags a Claude Code RequestError with an explicit provider %i status',
    (status) => {
      const error = agentError(`Internal error: API Error: ${status} Authentication Fails`, {
        errorKind: 'unknown'
      })

      expect(isProviderPromptError(error)).toBe(true)
    }
  )

  it.each(['ConnectionRefused', 'ECONNREFUSED', 'ENOTFOUND'])(
    'flags a Claude Code RequestError when the provider API is unreachable (%s)',
    (code) => {
      const error = agentError(`Internal error: API Error: Unable to connect to API (${code})`, {
        errorKind: 'unknown'
      })

      expect(isProviderPromptError(error)).toBe(true)
    }
  )

  it('does not infer a provider error from nearby but non-equivalent text', () => {
    expect(
      isProviderPromptError(
        agentError('Internal error: API Error: 500 Provider unavailable', {
          errorKind: 'unknown'
        })
      )
    ).toBe(false)
    expect(
      isProviderPromptError(
        agentError('Internal error: validation failed with status 400', {
          errorKind: 'unknown'
        })
      )
    ).toBe(false)
    expect(
      isProviderPromptError(
        agentError('Internal error: unable to connect to API (ConnectionRefused)', {
          errorKind: 'unknown'
        })
      )
    ).toBe(false)
    expect(
      isProviderPromptError(
        agentError('Internal error: Unable to connect to workspace (ConnectionRefused)', {
          errorKind: 'unknown'
        })
      )
    ).toBe(false)
    expect(
      isProviderPromptError(
        Object.assign(new Error('Internal error: API Error: 400 Invalid request'), {
          code: -32002,
          data: { errorKind: 'unknown' },
          name: 'RequestError'
        })
      )
    ).toBe(false)
    expect(isProviderPromptError(new Error('Internal error: API Error: 400 Invalid request'))).toBe(
      false
    )
    expect(
      isProviderPromptError(
        new Error('Internal error: API Error: Unable to connect to API (ConnectionRefused)')
      )
    ).toBe(false)
  })

  it('flags a provider resource-not-found (wrong model id / endpoint)', () => {
    const error = agentError(
      'Internal error: Not Found: {"error":{"message":"unknown model","type":"resource_not_found_error"}}'
    )

    expect(isProviderPromptError(error)).toBe(true)
  })

  it('does NOT flag an ACP-layer exception (no provider signal) — these stay reportable', () => {
    // A protocol not-found the resume path owns.
    expect(
      isProviderPromptError(Object.assign(new Error('Resource not found'), { code: -32002 }))
    ).toBe(false)
    // An app-layer throw with no agent tag.
    expect(isProviderPromptError(new Error('Agent session could not be created.'))).toBe(false)
    expect(isProviderPromptError('boom')).toBe(false)
  })
})

describe('OpenCode session failure classification', () => {
  it('keeps context overflow on the compaction recovery path', () => {
    expect(
      isOpenCodeSessionServiceFailure(
        agentError('context full', {
          service: 'session',
          errorName: 'ContextOverflowError'
        })
      )
    ).toBe(false)
    expect(
      isOpenCodeSessionServiceFailure(agentError('session missing', { service: 'session' }))
    ).toBe(true)
  })
})

const somaAgentRequest: ModelRequest = {
  requestId: 'request-1',
  instructions: 'Use only supplied tools.',
  messages: [{ id: 'user-1', role: 'user', content: [{ type: 'text', text: 'hello' }] }],
  tools: [],
  maxOutputTokens: 128
}

type SomaAgentModelFactory = typeof createChatCompletionsModel

const somaAgentFailure = async (
  create: SomaAgentModelFactory,
  fetchImpl: typeof globalThis.fetch
): Promise<Error> => {
  const model = create({
    endpoint: 'https://gateway.example/v1/model',
    model: 'fixture',
    apiKey: () => 'key',
    fetch: fetchImpl
  })
  try {
    for await (const event of model.stream(somaAgentRequest, new AbortController().signal)) {
      void event
    }
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  }
  throw new Error('expected the Soma Agent adapter to fail')
}

describe('Soma Agent bridge failure semantics', () => {
  const adapters = [
    ['Chat Completions', createChatCompletionsModel],
    ['Responses', createResponsesModel],
    ['Messages', createMessagesModel]
  ] as const

  it.each(adapters)(
    'explains a bridge-mapped 413 for %s as request-too-large with Session recovery',
    async (protocol, create) => {
      const error = await somaAgentFailure(create, async () =>
        Response.json(
          { error: { message: 'payload too large' } },
          { status: 400, headers: { 'x-open-science-upstream-status': '413' } }
        )
      )
      expect(error).toMatchObject({
        status: 413,
        message: `${protocol} HTTP 413`,
        diagnostics: { httpStatus: 400 }
      })

      const described = describePromptError(
        agentError('Internal error', { details: error.message }),
        { model: 'fixture' }
      )
      expect(described).toBe(
        'The request is too large for the model provider (HTTP 413). Start a new Session, or compact this one, then retry.'
      )
      expect(isReportableRunFailure(described)).toBe(false)
    }
  )

  it.each(adapters)(
    'keeps a %s 2xx protocol, SSE or stream failure off the HTTP-200 reportable path',
    async (protocol, create) => {
      const scenarios = [
        {
          name: 'non-JSON body',
          kind: 'protocol',
          description: 'The model request failed. Try again.',
          fetch: async () =>
            Response.json({ unexpected: true }, { status: 200, headers: { 'x-request-id': 'p1' } })
        },
        {
          name: 'SSE error',
          kind: 'protocol',
          description: 'The model request failed. Try again.',
          fetch: async () =>
            new Response('data: {"error":{"message":"private"}}\n\n', {
              status: 200,
              headers: { 'content-type': 'text/event-stream', 'x-request-id': 'p2' }
            })
        },
        {
          name: 'stream reset',
          kind: 'network',
          description:
            'Could not connect to the model provider. Check your network, proxy, or model settings, then try again.',
          fetch: async () => {
            const encoder = new TextEncoder()
            return new Response(
              new ReadableStream<Uint8Array>({
                start(controller) {
                  controller.enqueue(encoder.encode('data: {"choices":[]}\n\n'))
                },
                pull(controller) {
                  controller.error(new Error('private reset'))
                }
              }),
              {
                status: 200,
                headers: { 'content-type': 'text/event-stream', 'x-request-id': 'p3' }
              }
            )
          }
        }
      ] as const

      for (const scenario of scenarios) {
        const error = await somaAgentFailure(create, scenario.fetch)
        expect(error.message).toBe(`${protocol} ${scenario.kind} error`)
        expect(error.message).not.toContain('HTTP 200')
        expect(error).toMatchObject({ diagnostics: { httpStatus: 200 } })

        const acpError = agentError('Internal error', { details: error.message })
        const described = describePromptError(acpError)
        expect(described).toBe(scenario.description)
        expect(isProviderPromptError(acpError)).toBe(true)
        expect(isReportableRunFailure(described)).toBe(false)
      }
    }
  )
})

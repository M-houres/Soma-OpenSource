import { describe, expect, it, vi } from 'vitest'

import type { ModelEvent, ModelRequest } from '@aipoch/agent-harness'
import type { ResolvedProvider } from '../settings/provider-env'
import {
  createSomaAgentModel,
  resolveSomaAgentModelTarget,
  SomaAgentModelUnavailableError
} from './model'

const provider = (overrides: Partial<ResolvedProvider> = {}): ResolvedProvider => ({
  type: 'custom',
  baseUrl: 'https://gateway.example/v1',
  openaiBaseUrl: 'https://gateway.example/v1',
  model: 'scientific-model',
  key: 'provider-secret',
  apiEndpoints: ['openai'],
  supportsImageInput: true,
  ...overrides
})

const request = (): ModelRequest => ({
  requestId: 'request-1',
  instructions: 'Use only supplied tools.',
  messages: [{ id: 'user-1', role: 'user', content: [{ type: 'text', text: 'hello' }] }],
  tools: [],
  maxOutputTokens: 128
})

const sse = (): Response => {
  const body = [
    'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"ready"},"finish_reason":null}]}',
    '',
    'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":1}}',
    '',
    'data: [DONE]',
    '',
    ''
  ].join('\r\n')
  return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
}

describe('Soma Agent model adapter', () => {
  it('creates protocol-specific harness models from Soma provider settings', async () => {
    const fetchImpl = vi.fn(async () => sse())
    const model = createSomaAgentModel(provider(), {
      fetch: fetchImpl,
      reasoningEffort: 'high'
    })
    const events: ModelEvent[] = []
    for await (const event of model.stream(request(), new AbortController().signal)) {
      events.push(event)
    }

    expect(model.id).toContain('custom:scientific-model:chat-completions')
    expect(model.capabilities).toMatchObject({ tools: true, images: true })
    expect(fetchImpl).toHaveBeenCalledOnce()
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string | URL, RequestInit]
    expect(String(url)).toBe('https://gateway.example/v1/chat/completions')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer provider-secret')
    expect(new Headers(init.headers).get('user-agent')).toBe('Soma-Agent/0.1.0')
    expect(JSON.parse(String(init.body))).toMatchObject({ model: 'scientific-model' })
    expect(events.at(-1)).toMatchObject({
      type: 'finish',
      reason: 'complete',
      content: [{ type: 'text', text: 'ready' }]
    })
  })

  it('supports explicit protocol selection and rejects unauthenticated providers', () => {
    expect(
      resolveSomaAgentModelTarget(provider({ apiEndpoints: ['openai', 'responses'] }), {
        protocol: 'responses'
      })
    ).toEqual({
      protocol: 'responses',
      endpoint: 'https://gateway.example/v1/responses',
      model: 'scientific-model'
    })
    expect(() => createSomaAgentModel(provider({ key: undefined }))).toThrow(
      SomaAgentModelUnavailableError
    )
  })

  it('does not advertise image input unless the selected provider confirms it', async () => {
    const fetchImpl = vi.fn(async () => sse())
    const textOnly = createSomaAgentModel(provider({ supportsImageInput: undefined }), {
      fetch: fetchImpl
    })
    expect(textOnly.capabilities.images).toBe(false)
  })
})

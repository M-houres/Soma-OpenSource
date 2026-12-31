import { describe, expect, it } from 'vitest'

import {
  ProviderCoreAdapterError,
  resolveProviderCoreEndpoint,
  resolveProviderCoreModel,
  resolveProviderCoreReasoningParameters,
  resolveSomaHarnessProtocol
} from './provider-core-adapter'

describe('Provider Core adapter', () => {
  it('maps Soma endpoint declarations onto provider protocols with a stable preference', () => {
    expect(resolveSomaHarnessProtocol({ apiEndpoints: ['openai', 'responses'] })).toBe(
      'chat-completions'
    )
    expect(resolveSomaHarnessProtocol({ apiEndpoints: ['anthropic'] })).toBe('messages')
    expect(resolveSomaHarnessProtocol({ apiEndpoints: ['responses'] })).toBe('responses')
    expect(resolveSomaHarnessProtocol({ apiEndpoints: ['openai', 'responses'] }, 'responses')).toBe(
      'responses'
    )
  })

  it('resolves protocol-specific endpoints through @aipoch/providers', () => {
    const provider = {
      baseUrl: 'https://gateway.example',
      openaiBaseUrl: 'https://gateway.example/openai/v1',
      responsesBaseUrl: 'https://gateway.example/v1'
    }
    expect(resolveProviderCoreEndpoint(provider, 'messages')).toBe(
      'https://gateway.example/v1/messages'
    )
    expect(resolveProviderCoreEndpoint(provider, 'chat-completions')).toBe(
      'https://gateway.example/openai/v1/chat/completions'
    )
    expect(resolveProviderCoreEndpoint(provider, 'responses')).toBe(
      'https://gateway.example/v1/responses'
    )
  })

  it('uses Provider Core Responses URL semantics without depending on the Codex bridge', () => {
    expect(
      resolveProviderCoreEndpoint(
        { responsesBaseUrl: 'https://gateway.example/v1/responses?tenant=a' },
        'responses'
      )
    ).toBe('https://gateway.example/v1/responses?tenant=a')
    expect(
      resolveProviderCoreEndpoint(
        { openaiBaseUrl: 'https://gateway.example/openai/v1' },
        'responses'
      )
    ).toBe('https://gateway.example/openai/v1/responses')
    expect(
      resolveProviderCoreEndpoint({ baseUrl: 'https://gateway.example/proxy' }, 'responses')
    ).toBe('https://gateway.example/proxy/v1/responses')
    expect(() =>
      resolveProviderCoreEndpoint({ responsesBaseUrl: 'not a URL' }, 'responses')
    ).toThrow(ProviderCoreAdapterError)
  })

  it('uses provider-owned reasoning transports for each protocol', () => {
    expect(
      resolveProviderCoreReasoningParameters(
        { vendorId: 'deepseek', model: 'deepseek-chat', reasoningEffortTransport: undefined },
        'chat-completions',
        'high'
      )
    ).toEqual({ reasoningEffort: 'high', thinking: { type: 'enabled' } })
    expect(
      resolveProviderCoreReasoningParameters(
        { vendorId: 'minimax', model: 'MiniMax-M4', reasoningEffortTransport: undefined },
        'responses',
        'none'
      )
    ).toEqual({ reasoning: { effort: 'low' } })
    expect(
      resolveProviderCoreReasoningParameters(
        { vendorId: 'anthropic', model: 'claude-fable-5-2', reasoningEffortTransport: undefined },
        'messages',
        'high'
      )
    ).toEqual({ output_config: { effort: 'high' } })
    expect(
      resolveProviderCoreReasoningParameters(
        { vendorId: undefined, model: 'model', reasoningEffortTransport: undefined },
        'messages',
        'default'
      )
    ).toEqual({})
  })

  it('fails explicitly when the model or endpoint is missing', () => {
    expect(() => resolveProviderCoreEndpoint({}, 'chat-completions')).toThrow(
      ProviderCoreAdapterError
    )
    expect(() => resolveProviderCoreModel({}, undefined)).toThrow(ProviderCoreAdapterError)
  })
})

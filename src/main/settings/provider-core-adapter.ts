import {
  resolveChatCompletionsUrl,
  resolveChatReasoningTransport,
  resolveMessagesReasoningTransport,
  resolveMessagesUrl,
  resolveResponsesReasoningTransport,
  resolveResponsesUrl
} from '@aipoch/providers/protocol'
import type { Json } from '@aipoch/agent-harness'
import type { ModelProtocol, ModelReasoningEffort } from '@aipoch/providers'

import type { ChatApiEndpoint } from '../../shared/model-preference-contract'
import type { ResolvedReasoningEffort } from '../../shared/reasoning-effort'
import type { ResolvedProvider } from './provider-env'

export type SomaHarnessProtocol = ModelProtocol

export class ProviderCoreAdapterError extends Error {
  constructor(
    readonly code: 'missing-model' | 'missing-endpoint' | 'unsupported-endpoint',
    message: string
  ) {
    super(message)
    this.name = 'ProviderCoreAdapterError'
  }
}

const nonEmpty = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

const protocolForEndpoint = (endpoint: ChatApiEndpoint): SomaHarnessProtocol => {
  if (endpoint === 'anthropic') return 'messages'
  if (endpoint === 'openai') return 'chat-completions'
  return 'responses'
}

// Preserve the provider package's direct-call preference while respecting Soma's declared route set.
export const resolveSomaHarnessProtocol = (
  provider: Pick<ResolvedProvider, 'apiEndpoints'>,
  preferred?: SomaHarnessProtocol
): SomaHarnessProtocol => {
  if (preferred) return preferred
  const endpoints = provider.apiEndpoints?.length ? provider.apiEndpoints : (['anthropic'] as const)
  for (const preferredEndpoint of ['openai', 'anthropic', 'responses'] as const) {
    if (endpoints.includes(preferredEndpoint)) return protocolForEndpoint(preferredEndpoint)
  }
  throw new ProviderCoreAdapterError(
    'unsupported-endpoint',
    'The selected provider declares no supported model protocol.'
  )
}

export const resolveProviderCoreEndpoint = (
  provider: Pick<ResolvedProvider, 'baseUrl' | 'openaiBaseUrl' | 'responsesBaseUrl'>,
  protocol: SomaHarnessProtocol
): string => {
  if (protocol === 'messages') {
    const baseUrl = nonEmpty(provider.baseUrl) ?? nonEmpty(provider.openaiBaseUrl)
    if (!baseUrl) {
      throw new ProviderCoreAdapterError(
        'missing-endpoint',
        'The selected provider has no Anthropic-compatible base URL.'
      )
    }
    return resolveMessagesUrl(baseUrl)
  }
  if (protocol === 'chat-completions') {
    const baseUrl = nonEmpty(provider.openaiBaseUrl) ?? nonEmpty(provider.baseUrl)
    if (!baseUrl) {
      throw new ProviderCoreAdapterError(
        'missing-endpoint',
        'The selected provider has no Chat Completions-compatible base URL.'
      )
    }
    const url = resolveChatCompletionsUrl({ baseUrl })
    if (!url) {
      throw new ProviderCoreAdapterError(
        'unsupported-endpoint',
        'The provider Chat Completions base URL could not be normalized.'
      )
    }
    return url
  }
  const explicitBase = nonEmpty(provider.responsesBaseUrl) ?? nonEmpty(provider.openaiBaseUrl)
  const url = explicitBase
    ? resolveResponsesUrl({ chatCompletionsBaseUrl: explicitBase })
    : nonEmpty(provider.baseUrl)
      ? resolveResponsesUrl({ baseUrl: provider.baseUrl })
      : undefined
  if (!url) {
    throw new ProviderCoreAdapterError(
      'missing-endpoint',
      'The selected provider has no Responses-compatible base URL.'
    )
  }
  return url
}

const effortValue = (
  effort: ResolvedReasoningEffort | undefined
): ModelReasoningEffort | undefined => (effort && effort !== 'default' ? effort : undefined)

export const resolveProviderCoreReasoningParameters = (
  provider: Pick<ResolvedProvider, 'vendorId' | 'model' | 'reasoningEffortTransport'>,
  protocol: SomaHarnessProtocol,
  effort: ResolvedReasoningEffort | undefined
): Readonly<Record<string, Json>> => {
  const resolved = effortValue(effort)
  if (!resolved) return {}
  if (protocol === 'chat-completions') {
    return resolveChatReasoningTransport(
      provider.vendorId,
      provider.model,
      resolved,
      provider.reasoningEffortTransport
    ) as Readonly<Record<string, Json>>
  }
  if (protocol === 'responses') {
    return resolveResponsesReasoningTransport(
      provider.vendorId,
      provider.model,
      resolved
    ) as Readonly<Record<string, Json>>
  }
  const transport = resolveMessagesReasoningTransport(
    provider.vendorId,
    provider.model,
    resolved,
    provider.reasoningEffortTransport
  )
  return {
    ...(transport.thinking ? { thinking: transport.thinking } : {}),
    ...(transport.outputConfig ? { output_config: transport.outputConfig } : {})
  } as Readonly<Record<string, Json>>
}

export const resolveProviderCoreModel = (
  provider: Pick<ResolvedProvider, 'model'>,
  explicitModel?: string
): string => {
  const model = nonEmpty(explicitModel) ?? nonEmpty(provider.model)
  if (!model) {
    throw new ProviderCoreAdapterError(
      'missing-model',
      'The selected provider has no active model.'
    )
  }
  return model
}

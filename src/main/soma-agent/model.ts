import {
  createChatCompletionsModel,
  type ChatCompletionsOptions
} from '@aipoch/agent-harness/chat-completions'
import { createMessagesModel, type MessagesModelOptions } from '@aipoch/agent-harness/messages'
import { createResponsesModel, type ResponsesModelOptions } from '@aipoch/agent-harness/responses'
import type { AgentModel, Json } from '@aipoch/agent-harness'
import {
  normalizeProviderError,
  normalizeUpstreamError,
  providerErrorExcerpt
} from '@aipoch/providers/errors'
import { resolvePromptCachePlacement } from '@aipoch/providers'

import type { ResolvedReasoningEffort } from '../../shared/reasoning-effort'
import type { ResolvedProvider } from '../settings/provider-env'
import {
  ProviderCoreAdapterError,
  resolveProviderCoreEndpoint,
  resolveProviderCoreModel,
  resolveProviderCoreReasoningParameters,
  resolveSomaHarnessProtocol,
  type SomaHarnessProtocol
} from '../settings/provider-core-adapter'

export class SomaAgentModelUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'SomaAgentModelUnavailableError'
  }
}

export type SomaAgentModelOptions = Readonly<{
  protocol?: SomaHarnessProtocol
  model?: string
  endpoint?: string
  id?: string
  apiKey?: string
  sessionId?: string
  reasoningEffort?: ResolvedReasoningEffort
  maxOutputTokens?: number
  fetch?: typeof globalThis.fetch
  parameters?: Readonly<Record<string, Json>>
}>

export type SomaAgentModelTarget = Readonly<{
  protocol: SomaHarnessProtocol
  endpoint: string
  model: string
}>

export const resolveSomaAgentModelTarget = (
  provider: ResolvedProvider,
  options: Pick<SomaAgentModelOptions, 'protocol' | 'model' | 'endpoint'> = {}
): SomaAgentModelTarget => {
  const protocol = resolveSomaHarnessProtocol(provider, options.protocol)
  const explicitEndpoint = options.endpoint?.trim()
  try {
    return {
      protocol,
      endpoint: explicitEndpoint || resolveProviderCoreEndpoint(provider, protocol),
      model: resolveProviderCoreModel(provider, options.model)
    }
  } catch (error) {
    if (error instanceof ProviderCoreAdapterError) {
      throw new SomaAgentModelUnavailableError(error.message, { cause: error })
    }
    throw error
  }
}

export const createSomaAgentModel = (
  provider: ResolvedProvider,
  options: SomaAgentModelOptions = {}
): AgentModel => {
  const target = resolveSomaAgentModelTarget(provider, options)
  const apiKey = options.apiKey ?? provider.key
  if (!apiKey) {
    throw new SomaAgentModelUnavailableError(
      'Soma Agent requires an API key or a Soma-owned loopback model route.'
    )
  }
  const reasoningParameters = resolveProviderCoreReasoningParameters(
    { ...provider, model: target.model },
    target.protocol,
    options.reasoningEffort
  )
  const parameters = { ...reasoningParameters, ...(options.parameters ?? {}) }
  const baseFetch = options.fetch ?? globalThis.fetch
  const agentFetch: typeof fetch = async (input, init) => {
    const request = input instanceof Request ? input : undefined
    const headers = new Headers(init?.headers ?? request?.headers)
    headers.set('user-agent', 'Soma-Agent/0.1.0')
    const sessionId = options.sessionId?.trim()
    if (sessionId) headers.set('x-soma-agent-session-id', sessionId)
    return baseFetch(input, { ...init, headers })
  }
  const common = {
    endpoint: target.endpoint,
    model: target.model,
    id:
      options.id?.trim() ||
      `${provider.agentProviderId ?? provider.vendorId ?? provider.type}:${target.model}:${target.protocol}`,
    apiKey: () => apiKey,
    fetch: agentFetch,
    summarizeProviderError: providerErrorExcerpt,
    classifyProviderError: (
      failure: Parameters<NonNullable<ChatCompletionsOptions['classifyProviderError']>>[0],
      summarize?: Parameters<NonNullable<ChatCompletionsOptions['classifyProviderError']>>[1]
    ) =>
      failure.kind === 'http'
        ? normalizeUpstreamError(failure.response, failure.signal, summarize)
        : normalizeProviderError(failure.error, undefined, summarize),
    ...(Object.keys(parameters).length > 0 ? { parameters } : {}),
    inputCapabilities: { images: provider.supportsImageInput === true }
  }

  if (target.protocol === 'chat-completions') {
    return createChatCompletionsModel(common satisfies ChatCompletionsOptions)
  }
  if (target.protocol === 'responses') {
    return createResponsesModel(common satisfies ResponsesModelOptions)
  }
  const promptCachePlacement =
    provider.vendorId !== undefined
      ? resolvePromptCachePlacement(provider.vendorId, 'messages', target.model)
      : undefined
  return createMessagesModel({
    ...common,
    ...(promptCachePlacement ? { promptCachePlacement } : {})
  } satisfies MessagesModelOptions)
}

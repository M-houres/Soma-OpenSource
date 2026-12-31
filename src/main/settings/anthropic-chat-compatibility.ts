import { createHash, randomUUID } from 'node:crypto'
import type { ServerResponse } from 'node:http'

import { createLogger } from '@aipoch/diagnostics/node'
import { SOMA_MANAGED_REQUEST_MAX_OUTPUT_TOKENS } from '../../shared/soma-commerce'
import {
  observeProviderFailure,
  type ProviderFailureObserver
} from './provider-failure-observation'
import {
  DEFAULT_MAX_PROVIDER_RESPONSE_BYTES,
  consumeBoundedResponseBody,
  readBoundedResponseText
} from './bounded-response'
import {
  ProviderLoopbackHttpHost,
  ProviderLoopbackRequestError,
  writeProviderLoopbackJson as json,
  type ProviderLoopbackHttpRequest
} from './provider-loopback-http-host'
import {
  DeterministicProviderErrorReplay,
  isDeterministicProviderErrorStatus,
  providerErrorClientStatus,
  providerRequestFingerprint,
  providerRequestHeadersFingerprint,
  readBoundedProviderErrorBody
} from './provider-error-replay'
import { fetchProviderRequest } from './provider-fetch'
import { resolveProviderHttpAccess } from './provider-http-access'
import { ManagedCallIdRegistry } from './managed-call-id'
import {
  budgetPromptPayload,
  isSomaManagedGatewayUrl,
  payloadTooLargeStatusMessage,
  promptTooLargeMessage,
  resolvePromptPayloadLimit
} from './prompt-payload-budget'
import { countAnthropicInputTokens } from './xai-protocol'

const log = createLogger('anthropic-chat-compatibility')

type Json = Record<string, unknown>

type ProviderErrorSnapshot = Readonly<{
  body: Buffer
  headers: Record<string, string>
  status: number
}>

const ALLOWED_PATHS = new Set(['/v1/messages', '/v1/messages/count_tokens'])
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
])
const MAX_STREAM_EVENT_CHARS = 8 * 1024 * 1024
const IMAGE_TOKEN_ESTIMATE = 1_600

// The Anthropic wire protocol requires an opaque signature on thinking blocks. The compatibility
// bridge does not have Anthropic's verifier, so it emits a stable local signature and consumes the
// text, not the signature, when translating the history back to Chat Completions.
const thinkingSignature = (thinking: string): string =>
  `soma-${createHash('sha256').update(thinking).digest('hex')}`

const object = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const numberValue = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const stringValue = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined

const textOf = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .flatMap((part) =>
      object(part) &&
      (part.type === 'text' || part.type === 'input_text') &&
      typeof part.text === 'string'
        ? [part.text]
        : []
    )
    .join('')
}

const imagePart = (part: Json): Json | undefined => {
  if (part.type !== 'image' || !object(part.source)) return undefined
  const source = part.source
  if (source.type === 'base64') {
    const mediaType = stringValue(source.media_type)
    const data = stringValue(source.data)
    if (!mediaType || !data) return undefined
    return {
      type: 'image_url',
      image_url: { url: `data:${mediaType};base64,${data}` }
    }
  }
  if (source.type === 'url') {
    const url = stringValue(source.url)
    return url ? { type: 'image_url', image_url: { url } } : undefined
  }
  return undefined
}

const chatUserParts = (content: unknown): Json[] => {
  if (typeof content === 'string') {
    return content ? [{ type: 'text', text: content }] : []
  }
  if (!Array.isArray(content)) return []
  const parts: Json[] = []
  for (const rawPart of content) {
    if (!object(rawPart)) continue
    if (rawPart.type === 'text' && typeof rawPart.text === 'string' && rawPart.text) {
      parts.push({ type: 'text', text: rawPart.text })
      continue
    }
    if (rawPart.type === 'input_text' && typeof rawPart.text === 'string' && rawPart.text) {
      parts.push({ type: 'text', text: rawPart.text })
      continue
    }
    const image = imagePart(rawPart)
    if (image) parts.push(image)
  }
  return parts
}

const toolResultParts = (content: unknown): { images: Json[]; text: string } => {
  if (typeof content === 'string') return { images: [], text: content }
  if (!Array.isArray(content)) return { images: [], text: '' }
  const text = content
    .flatMap((part) =>
      object(part) &&
      (part.type === 'text' || part.type === 'input_text') &&
      typeof part.text === 'string'
        ? [part.text]
        : []
    )
    .join('\n')
  const images = content.flatMap((part) => {
    if (!object(part)) return []
    const image = imagePart(part)
    return image ? [image] : []
  })
  return { images, text }
}

const chatToolChoice = (value: unknown): unknown => {
  if (value === 'auto' || value === 'none' || value === 'required') return value
  if (!object(value)) return undefined
  if (value.type === 'auto') return 'auto'
  if (value.type === 'none') return 'none'
  if (value.type === 'any') return 'required'
  if (value.type === 'tool' && typeof value.name === 'string') {
    return { type: 'function', function: { name: value.name } }
  }
  return undefined
}

const parseToolArguments = (value: unknown): Json => {
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value) as unknown
    return object(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

const mapStopReason = (finishReason: unknown, hasToolCalls: boolean): string => {
  if (hasToolCalls || finishReason === 'tool_calls') return 'tool_use'
  if (finishReason === 'length') return 'max_tokens'
  if (finishReason === 'content_filter') return 'refusal'
  return 'end_turn'
}

const chatUsageToAnthropicUsage = (value: unknown): Json => {
  const usage = object(value) ? value : {}
  const promptTokens = numberValue(usage.prompt_tokens) ?? 0
  const completionTokens = numberValue(usage.completion_tokens) ?? 0
  const promptDetails = object(usage.prompt_tokens_details) ? usage.prompt_tokens_details : {}
  const cachedTokens = numberValue(promptDetails.cached_tokens) ?? 0
  const cacheCreationTokens = numberValue(usage.cache_creation_input_tokens) ?? 0
  const inputTokens = Math.max(0, promptTokens - cachedTokens - cacheCreationTokens)
  return {
    input_tokens: inputTokens,
    output_tokens: completionTokens,
    ...(cachedTokens > 0 ? { cache_read_input_tokens: cachedTokens } : {}),
    ...(cacheCreationTokens > 0 ? { cache_creation_input_tokens: cacheCreationTokens } : {})
  }
}

export const anthropicMessagesToChatCompletions = (
  body: Json,
  model: string,
  maxOutputTokens?: number
): Json => {
  const messages: Json[] = []
  const systemText = textOf(body.system)
  if (systemText) messages.push({ role: 'system', content: systemText })

  for (const rawMessage of Array.isArray(body.messages) ? body.messages : []) {
    if (!object(rawMessage) || typeof rawMessage.role !== 'string') continue
    const role = rawMessage.role
    if (role === 'system' || role === 'developer') {
      const system = textOf(rawMessage.content)
      if (system) messages.push({ role: 'system', content: system })
      continue
    }
    if (role === 'assistant') {
      const text = textOf(rawMessage.content)
      const reasoning = (Array.isArray(rawMessage.content) ? rawMessage.content : [])
        .flatMap((part) =>
          object(part) && part.type === 'thinking' && typeof part.thinking === 'string'
            ? [part.thinking]
            : []
        )
        .join('')
      const toolCalls: Json[] = []
      for (const part of Array.isArray(rawMessage.content) ? rawMessage.content : []) {
        if (!object(part) || part.type !== 'tool_use') continue
        const name = stringValue(part.name)
        if (!name) continue
        toolCalls.push({
          id: stringValue(part.id) ?? `toolu_${randomUUID()}`,
          type: 'function',
          function: {
            name,
            arguments: JSON.stringify(object(part.input) ? part.input : {})
          }
        })
      }
      if (reasoning || text || toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          content: text || null,
          ...(reasoning ? { reasoning_content: reasoning } : {}),
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {})
        })
      }
      continue
    }
    if (role !== 'user') continue

    const toolMessages: Json[] = []
    const toolImages: Json[] = []
    for (const part of Array.isArray(rawMessage.content) ? rawMessage.content : []) {
      if (!object(part) || part.type !== 'tool_result') continue
      const toolUseId = stringValue(part.tool_use_id)
      if (!toolUseId) continue
      const result = toolResultParts(part.content)
      const prefix = part.is_error === true ? '[Tool error] ' : ''
      toolMessages.push({
        role: 'tool',
        tool_call_id: toolUseId,
        content: `${prefix}${result.text}` || '(tool returned no text)'
      })
      toolImages.push(...result.images)
    }
    messages.push(...toolMessages)

    const userParts = chatUserParts(rawMessage.content)
    if (userParts.length > 0) {
      messages.push({
        role: 'user',
        content:
          userParts.length === 1 && userParts[0]?.type === 'text' ? userParts[0].text : userParts
      })
    }
    if (toolImages.length > 0) {
      messages.push({
        role: 'user',
        content: [{ type: 'text', text: 'Tool result image(s):' }, ...toolImages]
      })
    }
  }

  const tools = Array.isArray(body.tools)
    ? body.tools.flatMap((rawTool) => {
        if (!object(rawTool)) return []
        const name = stringValue(rawTool.name)
        if (!name) return []
        return [
          {
            type: 'function',
            function: {
              name,
              ...(stringValue(rawTool.description) ? { description: rawTool.description } : {}),
              parameters: object(rawTool.input_schema)
                ? rawTool.input_schema
                : { type: 'object', properties: {} }
            }
          }
        ]
      })
    : []
  const toolChoice = chatToolChoice(body.tool_choice)
  const maxTokens = numberValue(body.max_tokens)
  const requestedMaxTokens = maxTokens === undefined ? 4096 : Math.max(1, Math.floor(maxTokens))
  // Claude Code can request a 32K output window even when the selected managed model has a lower
  // configured cap. Clamp the request before it reaches the Soma gateway, keep a conservative
  // default for older settings that predate the managed-model limit, and never exceed the gateway's
  // per-call output ceiling. The gateway settles from actual usage.
  const outputCap = Math.max(
    1,
    Math.min(Math.floor(maxOutputTokens ?? 4096), SOMA_MANAGED_REQUEST_MAX_OUTPUT_TOKENS)
  )
  const stream = body.stream === true
  const stopSequences = Array.isArray(body.stop_sequences)
    ? body.stop_sequences.filter((value): value is string => typeof value === 'string')
    : []

  return {
    model,
    messages,
    max_tokens: Math.min(requestedMaxTokens, outputCap),
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    ...(numberValue(body.temperature) !== undefined ? { temperature: body.temperature } : {}),
    ...(numberValue(body.top_p) !== undefined ? { top_p: body.top_p } : {}),
    ...(stopSequences.length > 0 ? { stop: stopSequences } : {})
  }
}

export const chatCompletionToAnthropicMessage = (body: Json, model: string): Json => {
  const choices = Array.isArray(body.choices) ? body.choices : []
  const choice = object(choices[0]) ? choices[0] : {}
  const message = object(choice.message) ? choice.message : {}
  const content: Json[] = []
  const reasoning = textOf(message.reasoning_content)
  if (reasoning) {
    content.push({
      type: 'thinking',
      thinking: reasoning,
      signature: thinkingSignature(reasoning)
    })
  }
  const text = textOf(message.content)
  if (text) content.push({ type: 'text', text })
  const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : []
  let toolCallCount = 0
  for (const rawCall of toolCalls) {
    if (!object(rawCall) || !object(rawCall.function)) continue
    const name = stringValue(rawCall.function.name)
    if (!name) continue
    content.push({
      type: 'tool_use',
      id: stringValue(rawCall.id) ?? `toolu_${randomUUID()}`,
      name,
      input: parseToolArguments(rawCall.function.arguments)
    })
    toolCallCount += 1
  }
  if (content.length === 0) content.push({ type: 'text', text: '' })
  return {
    id: stringValue(body.id) ?? `msg_${randomUUID()}`,
    type: 'message',
    role: 'assistant',
    model,
    content,
    stop_reason: mapStopReason(choice.finish_reason, toolCallCount > 0),
    stop_sequence: null,
    usage: chatUsageToAnthropicUsage(body.usage)
  }
}

const stripImagesForTokenCount = (value: unknown): { images: number; value: unknown } => {
  if (Array.isArray(value)) {
    let images = 0
    const stripped = value.map((entry) => {
      const result = stripImagesForTokenCount(entry)
      images += result.images
      return result.value
    })
    return { images, value: stripped }
  }
  if (!object(value)) return { images: 0, value }
  if (value.type === 'image' && object(value.source)) {
    return {
      images: 1,
      value: {
        ...value,
        source: {
          ...value.source,
          ...(value.source.type === 'base64' ? { data: '' } : {}),
          ...(value.source.type === 'url' ? { url: '' } : {})
        }
      }
    }
  }
  let images = 0
  const stripped = Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      const result = stripImagesForTokenCount(entry)
      images += result.images
      return [key, result.value]
    })
  )
  return { images, value: stripped }
}

const countAnthropicBodyTokens = (body: Json): number => {
  const stripped = stripImagesForTokenCount({
    system: body.system,
    messages: body.messages,
    tools: body.tools
  })
  return countAnthropicInputTokens(stripped.value as Json) + stripped.images * IMAGE_TOKEN_ESTIMATE
}

const anthropicErrorType = (status: number): string => {
  if (status === 401) return 'authentication_error'
  if (status === 403) return 'permission_error'
  if (status === 404) return 'not_found_error'
  if (status === 429) return 'rate_limit_error'
  if (status >= 500) return 'api_error'
  return 'invalid_request_error'
}

const anthropicError = (type: string, message: string, extra?: Json): Json => ({
  type: 'error',
  error: { type, message, ...extra }
})

const MAX_PROVIDER_ERROR_DETAILS_BYTES = 16 * 1024

const providerErrorDetails = (payload: unknown): Json | undefined => {
  if (!object(payload) || !object(payload.error)) return undefined
  const source = payload.error
  const code = stringValue(source.code)
  const details = object(source.details) ? source.details : undefined
  if (!code && !details) return undefined
  const safe: Json = {}
  if (code) safe.code = code
  if (details) {
    try {
      const serialized = JSON.stringify(details)
      if (Buffer.byteLength(serialized, 'utf8') <= MAX_PROVIDER_ERROR_DETAILS_BYTES) {
        safe.details = details
      }
    } catch {
      // Ignore non-serializable provider details; the bounded error message is still forwarded.
    }
  }
  return Object.keys(safe).length > 0 ? safe : undefined
}

// Rejections raised before Soma reserves points or contacts an upstream. Retrying the same logical
// call cannot replay a billed request, so the SDK may safely back off and try again. Everything else
// stays terminal: a 5xx after a call started may already have consumed upstream capacity.
const SOMA_PRE_ADMISSION_RETRY_CODES = new Set([
  'model_gateway_saturated',
  'model_gateway_user_limit',
  'reservation_concurrency_limit',
  'low_balance_concurrency_limit'
])

const upstreamErrorMessage = (payload: unknown): string | undefined => {
  if (!object(payload)) return undefined
  if (object(payload.error)) {
    const message = stringValue(payload.error.message)
    if (message) return message
  }
  return stringValue(payload.message)
}

const requestHeaders = (
  request: ProviderLoopbackHttpRequest,
  credential: string | undefined,
  target: AnthropicChatCompatibilityTarget,
  attribution: AnthropicChatCompatibilityAttribution | undefined,
  managedCallId: string | undefined
): Headers => {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    const normalized = name.toLowerCase()
    if (
      HOP_BY_HOP_HEADERS.has(normalized) ||
      normalized === 'accept-encoding' ||
      normalized === 'authorization' ||
      normalized === 'x-api-key' ||
      normalized.startsWith('sec-fetch-') ||
      normalized.startsWith('anthropic-') ||
      normalized.startsWith('x-soma-') ||
      normalized === 'x-claude-code-session-id' ||
      value === undefined
    ) {
      continue
    }
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item)
    } else {
      headers.set(name, value)
    }
  }
  if (credential) {
    headers.set('authorization', `Bearer ${credential}`)
    if (managedCallId) headers.set('x-soma-call-id', managedCallId)
    headers.set('x-soma-framework-id', target.frameworkId ?? 'claude-code')
  }
  if (attribution?.projectId) {
    headers.set('x-soma-project-id', attribution.projectId)
  }
  if (attribution?.sessionId) {
    headers.set('x-soma-session-id', attribution.sessionId)
  }
  if (attribution?.caseId) {
    headers.set('x-soma-case-id', attribution.caseId)
  }
  headers.set('content-type', 'application/json')
  return headers
}

const responseHeaders = (source: Headers): Record<string, string> => {
  const headers: Record<string, string> = {}
  for (const [name, value] of source) {
    const normalized = name.toLowerCase()
    if (
      HOP_BY_HOP_HEADERS.has(normalized) ||
      normalized === 'authorization' ||
      normalized === 'x-api-key' ||
      normalized === 'set-cookie'
    ) {
      continue
    }
    headers[name] = value
  }
  return headers
}

const replayHeaders = (source: Headers): Headers => {
  const headers = new Headers(source)
  headers.delete('authorization')
  headers.delete('x-api-key')
  headers.delete('x-soma-call-id')
  return headers
}

const parseSseBlock = (block: string): { comments: string[]; data: string; event: string } => {
  const comments: string[] = []
  const data: string[] = []
  let event = ''
  for (const rawLine of block.split(/\r?\n/u)) {
    const line = rawLine.replace(/\r$/u, '')
    if (!line) continue
    if (line.startsWith(':')) {
      comments.push(line)
      continue
    }
    const separator = line.indexOf(':')
    const field = separator < 0 ? line : line.slice(0, separator)
    const value = separator < 0 ? '' : line.slice(separator + 1).replace(/^ /u, '')
    if (field === 'event') event = value
    else if (field === 'data') data.push(value)
  }
  return { comments, data: data.join('\n'), event }
}

class AnthropicSseWriter {
  private messageId: string
  private readonly fixedMessageId: boolean
  private messageModel: string
  private started = false
  private terminal = false
  private nextBlockIndex = 0
  private thinkingBlockIndex: number | undefined
  private thinkingBlockOpen = false
  private thinkingText = ''
  private textBlockIndex: number | undefined
  private textBlockOpen = false
  private readonly toolBlocks = new Map<
    number,
    { arguments: string; blockIndex?: number; id?: string; name: string; open: boolean }
  >()
  private stopReason: string | undefined
  private usage: Json | undefined
  private somaUsage: string | undefined

  constructor(
    private readonly response: ServerResponse,
    fallbackModel: string,
    managedMessageId?: string
  ) {
    this.messageModel = fallbackModel
    this.messageId = managedMessageId ?? `msg_${randomUUID()}`
    this.fixedMessageId = managedMessageId !== undefined
  }

  private event(type: string, data: unknown): void {
    if (this.response.destroyed || this.response.writableEnded) return
    this.response.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  private ensureStarted(): void {
    if (this.started) return
    this.started = true
    this.event('message_start', {
      type: 'message_start',
      message: {
        id: this.messageId,
        type: 'message',
        role: 'assistant',
        model: this.messageModel,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 }
      }
    })
  }

  acceptChunk(chunk: Json): void {
    if (this.terminal) return
    const id = stringValue(chunk.id)
    if (id && !this.fixedMessageId) this.messageId = id
    const model = stringValue(chunk.model)
    if (model) this.messageModel = model
    this.ensureStarted()

    const choices = Array.isArray(chunk.choices) ? chunk.choices : []
    const choice = object(choices[0]) ? choices[0] : undefined
    if (choice) {
      const delta = object(choice.delta) ? choice.delta : {}
      if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
        this.writeThinking(delta.reasoning_content)
      }
      if (typeof delta.content === 'string' && delta.content.length > 0) {
        this.closeThinkingBlock()
        this.writeText(delta.content)
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const rawCall of delta.tool_calls) {
          if (object(rawCall)) this.writeToolDelta(rawCall)
        }
      }
      const finishReason = choice.finish_reason
      if (typeof finishReason === 'string') this.stopReason = finishReason
    }
    if (object(chunk.usage)) this.usage = chunk.usage
  }

  acceptSseBlock(block: string): void {
    if (this.terminal) return
    const parsed = parseSseBlock(block)
    for (const comment of parsed.comments) {
      if (comment.startsWith(': soma-usage ')) this.somaUsage = comment
    }
    if (parsed.event === 'error' || parsed.event === 'soma.error') {
      let message = 'The upstream model stream failed.'
      if (parsed.data) {
        try {
          message = upstreamErrorMessage(JSON.parse(parsed.data) as unknown) ?? message
        } catch {
          // Keep the generic upstream-stream message when the error frame is not JSON.
        }
      }
      this.fail(message)
      return
    }
    if (!parsed.data || parsed.data === '[DONE]') return
    let chunk: unknown
    try {
      chunk = JSON.parse(parsed.data) as unknown
    } catch {
      throw new ProviderLoopbackRequestError('The upstream stream returned invalid JSON.')
    }
    if (!object(chunk)) {
      throw new ProviderLoopbackRequestError('The upstream stream returned a non-object event.')
    }
    if (chunk.error !== undefined) {
      this.fail(upstreamErrorMessage(chunk) ?? 'The upstream model stream failed.')
      return
    }
    this.acceptChunk(chunk)
  }

  private writeText(text: string): void {
    if (!this.textBlockOpen) {
      this.textBlockIndex = this.nextBlockIndex
      this.nextBlockIndex += 1
      this.textBlockOpen = true
      this.event('content_block_start', {
        type: 'content_block_start',
        index: this.textBlockIndex,
        content_block: { type: 'text', text: '' }
      })
    }
    this.event('content_block_delta', {
      type: 'content_block_delta',
      index: this.textBlockIndex,
      delta: { type: 'text_delta', text }
    })
  }

  private writeThinking(text: string): void {
    if (!this.thinkingBlockOpen) {
      this.thinkingBlockIndex = this.nextBlockIndex
      this.nextBlockIndex += 1
      this.thinkingBlockOpen = true
      this.event('content_block_start', {
        type: 'content_block_start',
        index: this.thinkingBlockIndex,
        content_block: { type: 'thinking', thinking: '', signature: '' }
      })
    }
    this.thinkingText += text
    this.event('content_block_delta', {
      type: 'content_block_delta',
      index: this.thinkingBlockIndex,
      delta: { type: 'thinking_delta', thinking: text }
    })
  }

  private writeToolDelta(call: Json): void {
    const index = numberValue(call.index) ?? 0
    let state = this.toolBlocks.get(index)
    if (!state) {
      state = { arguments: '', name: '', open: false }
      this.toolBlocks.set(index, state)
    }
    const id = stringValue(call.id)
    if (id) state.id = id
    const fn = object(call.function) ? call.function : {}
    const name = stringValue(fn.name)
    if (name && !state.name) state.name = name
    const argumentsDelta = stringValue(fn.arguments)
    if (argumentsDelta) state.arguments += argumentsDelta
    if (!state.open && state.name) {
      this.closeThinkingBlock()
      this.closeTextBlock()
      state.blockIndex = this.nextBlockIndex
      this.nextBlockIndex += 1
      state.open = true
      this.event('content_block_start', {
        type: 'content_block_start',
        index: state.blockIndex,
        content_block: {
          type: 'tool_use',
          id: state.id ?? `toolu_${randomUUID()}`,
          name: state.name,
          input: {}
        }
      })
      if (state.arguments) {
        this.event('content_block_delta', {
          type: 'content_block_delta',
          index: state.blockIndex,
          delta: { type: 'input_json_delta', partial_json: state.arguments }
        })
        state.arguments = ''
      }
    } else if (state.open && argumentsDelta) {
      this.event('content_block_delta', {
        type: 'content_block_delta',
        index: state.blockIndex,
        delta: { type: 'input_json_delta', partial_json: argumentsDelta }
      })
    }
  }

  private closeTextBlock(): void {
    if (!this.textBlockOpen || this.textBlockIndex === undefined) return
    this.event('content_block_stop', {
      type: 'content_block_stop',
      index: this.textBlockIndex
    })
    this.textBlockOpen = false
    this.textBlockIndex = undefined
  }

  private closeThinkingBlock(): void {
    if (!this.thinkingBlockOpen || this.thinkingBlockIndex === undefined) return
    this.event('content_block_delta', {
      type: 'content_block_delta',
      index: this.thinkingBlockIndex,
      delta: {
        type: 'signature_delta',
        signature: thinkingSignature(this.thinkingText)
      }
    })
    this.event('content_block_stop', {
      type: 'content_block_stop',
      index: this.thinkingBlockIndex
    })
    this.thinkingBlockOpen = false
    this.thinkingBlockIndex = undefined
    this.thinkingText = ''
  }

  private closeToolBlocks(): void {
    const open = [...this.toolBlocks.values()]
      .filter((state) => state.open && state.blockIndex !== undefined)
      .sort((left, right) => (left.blockIndex ?? 0) - (right.blockIndex ?? 0))
    for (const state of open) {
      this.event('content_block_stop', {
        type: 'content_block_stop',
        index: state.blockIndex
      })
      state.open = false
    }
  }

  end(): void {
    if (this.terminal) return
    this.terminal = true
    this.ensureStarted()
    this.closeThinkingBlock()
    this.closeTextBlock()
    this.closeToolBlocks()
    const hasToolCalls = [...this.toolBlocks.values()].some(
      (state) => state.blockIndex !== undefined
    )
    this.event('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: mapStopReason(this.stopReason, hasToolCalls) },
      usage: this.usage ? chatUsageToAnthropicUsage(this.usage) : { output_tokens: 0 }
    })
    if (this.somaUsage && !this.response.destroyed && !this.response.writableEnded) {
      this.response.write(`${this.somaUsage}\n\n`)
    }
    this.event('message_stop', { type: 'message_stop' })
  }

  fail(message: string): void {
    if (this.terminal) return
    this.terminal = true
    this.event('error', anthropicError('api_error', message))
  }
}

export type AnthropicChatCompatibilityAttribution = Readonly<{
  projectId?: string
  sessionId?: string
  caseId?: string
}>

export type AnthropicChatCompatibilityTarget = Readonly<{
  id: string
  endpoint: string
  key?: string
  resolveCredential?: () => Promise<string | undefined>
  frameworkId?: string
  onUnauthorized?: () => Promise<void>
  onProviderFailure?: ProviderFailureObserver
  allowInsecureHttp?: boolean
  isInsecureHttpAllowed?: (url: string) => Promise<boolean>
  model: string
  maxOutputTokens?: number
  // Static attribution is retained for focused bridge tests and non-session callers. Managed
  // Claude traffic uses request-level resolution because one connection can host many Sessions.
  attribution?: AnthropicChatCompatibilityAttribution
  resolveAttribution?: (
    providerSessionId: string
  ) =>
    | AnthropicChatCompatibilityAttribution
    | undefined
    | Promise<AnthropicChatCompatibilityAttribution | undefined>
}>

export type AnthropicChatCompatibilityConnection = Readonly<{
  baseUrl: string
  token: string
}>

export class AnthropicChatCompatibilityBridge {
  private readonly targets: ReadonlyMap<string, AnthropicChatCompatibilityTarget>
  private readonly host: ProviderLoopbackHttpHost<AnthropicChatCompatibilityConnection>
  private target: AnthropicChatCompatibilityTarget
  private readonly fetchImpl: typeof fetch
  private readonly deterministicErrors =
    new DeterministicProviderErrorReplay<ProviderErrorSnapshot>()
  private readonly managedCallIds = new ManagedCallIdRegistry()

  constructor(
    targets: readonly AnthropicChatCompatibilityTarget[],
    initialTargetId: string,
    fetchImpl: typeof fetch = fetch
  ) {
    this.targets = new Map(targets.map((target) => [target.id, target]))
    const initial = this.targets.get(initialTargetId)
    this.fetchImpl = fetchImpl
    if (!initial) throw new Error('The initial Anthropic Chat bridge target is not registered.')
    this.target = initial
    this.host = new ProviderLoopbackHttpHost({
      diagnosticName: 'anthropic-chat-compatibility',
      credentialMode: 'bearer-or-api-key',
      createConnection: (origin, token) => Object.freeze({ baseUrl: origin, token }),
      onUnauthorized: (response) =>
        json(response, 401, anthropicError('authentication_error', 'Unauthorized')),
      onError: (error, response) => {
        if (response.headersSent) {
          response.destroy(error instanceof Error ? error : undefined)
          return
        }
        json(
          response,
          error instanceof ProviderLoopbackRequestError ? 400 : 502,
          anthropicError(
            error instanceof ProviderLoopbackRequestError ? 'invalid_request_error' : 'api_error',
            error instanceof Error ? error.message : 'The Anthropic compatibility request failed.'
          )
        )
      },
      handle: (request, response) => this.handle(request, response)
    })
  }

  setTarget(targetId: string): boolean {
    const target = this.targets.get(targetId)
    if (!target) return false
    if (this.target.id !== target.id) {
      this.deterministicErrors.clear()
      this.managedCallIds.clear()
    }
    this.target = target
    return true
  }

  clearErrorReplay(): void {
    this.deterministicErrors.clear()
  }

  start(): Promise<AnthropicChatCompatibilityConnection> {
    return this.host.start()
  }

  close(): Promise<void> {
    this.deterministicErrors.clear()
    this.managedCallIds.clear()
    return this.host.close()
  }

  private async handle(
    request: ProviderLoopbackHttpRequest,
    response: ServerResponse
  ): Promise<void> {
    if (request.method !== 'POST') {
      json(response, 405, anthropicError('invalid_request_error', 'Method not allowed'))
      return
    }
    const path = request.url.pathname
    if (!ALLOWED_PATHS.has(path)) {
      json(response, 404, anthropicError('not_found_error', 'Not found'))
      return
    }

    const target = this.target
    const parsed = await request.readJsonObject()
    if (path === '/v1/messages/count_tokens') {
      json(response, 200, { input_tokens: countAnthropicBodyTokens(parsed) })
      return
    }

    const credential = target.resolveCredential
      ? await target.resolveCredential().catch(() => undefined)
      : target.key
    if (target.resolveCredential && !credential?.trim()) {
      json(
        response,
        401,
        anthropicError('authentication_error', 'Sign in to Soma before using managed models.')
      )
      return
    }

    const endpoint = new URL(target.endpoint)
    if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') {
      throw new Error('The Anthropic Chat bridge target has no valid endpoint URL.')
    }
    const upstreamChatBody = anthropicMessagesToChatCompletions(
      parsed,
      target.model,
      target.maxOutputTokens
    )
    const budget = isSomaManagedGatewayUrl(target.endpoint)
      ? budgetPromptPayload(upstreamChatBody, resolvePromptPayloadLimit())
      : undefined
    if (budget && !budget.ok) {
      log.warn('provider request exceeded the payload budget', {
        target: target.id,
        bytes: budget.bytes,
        limitBytes: budget.limitBytes
      })
      json(
        response,
        413,
        anthropicError(
          'invalid_request_error',
          promptTooLargeMessage(budget.bytes, budget.limitBytes)
        ),
        { 'x-should-retry': 'false' }
      )
      return
    }
    if (budget?.reduced) {
      log.warn('provider request reduced to fit the payload budget', {
        target: target.id,
        bytes: budget.bytes,
        ...budget.reduction
      })
    }
    // Reuse the serialized form from the budget: it was already produced while measuring, and a
    // multi-megabyte request must not be stringified twice on the hot path.
    const body =
      budget !== undefined && budget.ok ? budget.serialized : JSON.stringify(upstreamChatBody)
    const providerSessionId = request.headers['x-claude-code-session-id']
    const trustedProviderSessionId =
      typeof providerSessionId === 'string' ? providerSessionId.trim() : undefined
    const requestAttribution = target.resolveAttribution
      ? trustedProviderSessionId &&
        trustedProviderSessionId.length <= 256 &&
        !trustedProviderSessionId.includes(',')
        ? await target.resolveAttribution(trustedProviderSessionId)
        : undefined
      : undefined
    const attribution = requestAttribution ?? target.attribution
    const managedCallId = credential?.trim()
      ? this.managedCallIds.callIdFor(
          request.headers,
          providerRequestFingerprint(
            target.id,
            credential.trim(),
            endpoint.toString(),
            body,
            JSON.stringify(attribution ?? null)
          )
        )
      : undefined
    const headers = requestHeaders(request, credential?.trim(), target, attribution, managedCallId)
    const replayKey = providerRequestFingerprint(
      target.id,
      endpoint.toString(),
      providerRequestHeadersFingerprint(replayHeaders(headers)),
      body
    )
    const replay = this.deterministicErrors.get(replayKey)
    if (replay) {
      response.writeHead(replay.status, replay.headers)
      response.end(replay.body)
      return
    }

    const startedAt = Date.now()
    const allowInsecureHttp = await resolveProviderHttpAccess(target, endpoint)
    const upstream = await fetchProviderRequest(this.fetchImpl, endpoint, {
      method: 'POST',
      headers,
      body,
      signal: request.signal,
      allowInsecureHttp
    })
    if (upstream.status === 401 && target.onUnauthorized) {
      await target.onUnauthorized().catch(() => undefined)
    }

    if (!upstream.ok) {
      const upstreamBody = await readBoundedProviderErrorBody(upstream, {
        signal: request.signal
      })
      await observeProviderFailure(
        target.onProviderFailure,
        { model: target.model, endpoint: 'anthropic', startedAt },
        upstream.status,
        upstreamBody.complete ? upstreamBody.body.toString('utf8') : undefined
      )
      let payload: unknown
      if (upstreamBody.complete) {
        try {
          payload = JSON.parse(upstreamBody.body.toString('utf8')) as unknown
        } catch {
          payload = undefined
        }
      }
      const upstreamDetail = upstreamErrorMessage(payload)
      const message =
        upstream.status === 413
          ? upstreamDetail !== undefined &&
            !upstreamDetail.includes('too large for the model gateway')
            ? `${payloadTooLargeStatusMessage()} Upstream detail: ${upstreamDetail}`
            : payloadTooLargeStatusMessage()
          : (upstreamDetail ?? `The Soma model gateway returned status ${upstream.status}.`)
      const headersToSend = responseHeaders(upstream.headers)
      headersToSend['content-type'] = 'application/json'
      headersToSend['x-open-science-upstream-status'] = String(upstream.status)
      // Only rejections raised before Soma creates a reservation may be retried with the same
      // managed call id: replaying a request whose reservation already exists would surface a
      // misleading 409 (or, worse, bill twice). Provider-capacity and post-dispatch failures
      // therefore stay terminal even though they arrive as 429/5xx.
      const upstreamError = object(payload) && object(payload.error) ? payload.error : undefined
      const upstreamErrorCode = upstreamError ? stringValue(upstreamError.code) : undefined
      const retryablePreAdmission =
        upstreamErrorCode !== undefined && SOMA_PRE_ADMISSION_RETRY_CODES.has(upstreamErrorCode)
      headersToSend['x-should-retry'] = retryablePreAdmission ? 'true' : 'false'
      if (retryablePreAdmission && !headersToSend['retry-after']) {
        headersToSend['retry-after'] = '1'
      }
      const responseBody = Buffer.from(
        JSON.stringify(
          anthropicError(
            anthropicErrorType(upstream.status),
            message,
            upstream.status === 402 ? providerErrorDetails(payload) : undefined
          )
        )
      )
      headersToSend['content-length'] = String(responseBody.byteLength)
      const status = providerErrorClientStatus(upstream.status)
      const snapshot = { body: responseBody, headers: headersToSend, status }
      if (isDeterministicProviderErrorStatus(upstream.status)) {
        this.deterministicErrors.remember(replayKey, upstream.status, snapshot)
      }
      response.writeHead(status, headersToSend)
      response.end(responseBody)
      return
    }

    const wantsStream = parsed.stream === true
    const contentType = upstream.headers.get('content-type') ?? ''
    if (wantsStream && contentType.includes('text/event-stream')) {
      const headersToSend = responseHeaders(upstream.headers)
      response.writeHead(upstream.status, {
        ...headersToSend,
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no'
      })
      await this.writeAnthropicStream(response, upstream, target.model, managedCallId)
      return
    }

    const payload = JSON.parse(
      await readBoundedResponseText(
        upstream,
        DEFAULT_MAX_PROVIDER_RESPONSE_BYTES,
        'Anthropic Chat compatibility upstream response'
      )
    ) as unknown
    if (!object(payload)) throw new Error('The upstream response must be a JSON object.')
    const translated = chatCompletionToAnthropicMessage(payload, target.model)
    if (managedCallId) translated.id = managedCallId
    const headersToSend = responseHeaders(upstream.headers)
    headersToSend['content-type'] = 'application/json'
    if (wantsStream) {
      response.writeHead(upstream.status, {
        ...headersToSend,
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform'
      })
      this.writeAnthropicStreamFromMessage(response, translated)
      return
    }
    response.writeHead(upstream.status, headersToSend)
    response.end(JSON.stringify(translated))
  }

  private async writeAnthropicStream(
    response: ServerResponse,
    upstream: Response,
    model: string,
    managedCallId: string | undefined
  ): Promise<void> {
    const writer = new AnthropicSseWriter(response, model, managedCallId)
    const decoder = new TextDecoder()
    let buffer = ''

    const consume = (text: string, flush = false): void => {
      buffer += text
      const blocks = buffer.split(/\r?\n\r?\n/u)
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        if (!block.trim()) continue
        if (block.length > MAX_STREAM_EVENT_CHARS) {
          throw new ProviderLoopbackRequestError('The upstream stream event was too large.')
        }
        writer.acceptSseBlock(block)
      }
      if (flush && buffer.trim()) {
        if (buffer.length > MAX_STREAM_EVENT_CHARS) {
          throw new ProviderLoopbackRequestError('The upstream stream event was too large.')
        }
        writer.acceptSseBlock(buffer)
        buffer = ''
      }
      if (buffer.length > MAX_STREAM_EVENT_CHARS) {
        throw new ProviderLoopbackRequestError('The upstream stream event was too large.')
      }
    }

    try {
      await consumeBoundedResponseBody(
        upstream,
        DEFAULT_MAX_PROVIDER_RESPONSE_BYTES,
        'Anthropic Chat compatibility upstream stream',
        (chunk) => consume(decoder.decode(chunk, { stream: true }))
      )
      consume(decoder.decode(), true)
      writer.end()
    } catch (error) {
      writer.fail(error instanceof Error ? error.message : 'The upstream model stream failed.')
    } finally {
      if (!response.destroyed && !response.writableEnded) response.end()
    }
  }

  private writeAnthropicStreamFromMessage(response: ServerResponse, message: Json): void {
    const content = Array.isArray(message.content) ? message.content : []
    const usage = object(message.usage) ? message.usage : { input_tokens: 0, output_tokens: 0 }
    const event = (type: string, data: unknown): void => {
      if (response.destroyed || response.writableEnded) return
      response.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`)
    }

    event('message_start', {
      type: 'message_start',
      message: { ...message, content: [], usage }
    })
    content.forEach((rawBlock, index) => {
      if (!object(rawBlock)) return
      if (rawBlock.type === 'tool_use') {
        event('content_block_start', {
          type: 'content_block_start',
          index,
          content_block: {
            type: 'tool_use',
            id: stringValue(rawBlock.id) ?? `toolu_${randomUUID()}`,
            name: stringValue(rawBlock.name) ?? 'tool',
            input: {}
          }
        })
        event('content_block_delta', {
          type: 'content_block_delta',
          index,
          delta: {
            type: 'input_json_delta',
            partial_json: JSON.stringify(object(rawBlock.input) ? rawBlock.input : {})
          }
        })
      } else {
        event('content_block_start', {
          type: 'content_block_start',
          index,
          content_block: { type: 'text', text: '' }
        })
        event('content_block_delta', {
          type: 'content_block_delta',
          index,
          delta: { type: 'text_delta', text: String(rawBlock.text ?? '') }
        })
      }
      event('content_block_stop', { type: 'content_block_stop', index })
    })
    event('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: message.stop_reason ?? 'end_turn' },
      usage
    })
    event('message_stop', { type: 'message_stop' })
    response.end()
  }
}

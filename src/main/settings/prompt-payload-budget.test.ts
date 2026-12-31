import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES,
  MANAGED_GATEWAY_BODY_LIMIT_BYTES,
  IMAGE_STUB,
  PROMPT_PAYLOAD_LIMIT_ENV,
  SOMA_OPS_URL_ENV,
  TOOL_RESULT_STUB,
  budgetPromptPayload,
  isSomaManagedGatewayUrl,
  jsonByteLength,
  payloadTooLargeStatusMessage,
  serializePromptPayload,
  resolvePromptPayloadLimit
} from './prompt-payload-budget'

const toolMessage = (index: number, chars = 4_000) => ({
  role: 'tool',
  tool_call_id: `call_${index}`,
  content: 'x'.repeat(chars)
})

const chatBody = (messages: unknown[]) => ({ model: 'deepseek-flash', messages })

describe('budgetPromptPayload', () => {
  it('returns the original body untouched when it already fits', () => {
    const body = chatBody([{ role: 'user', content: 'hello' }])
    const result = budgetPromptPayload(body, 64 * 1024)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.reduced).toBe(false)
    expect(result.body).toBe(body)
    // The wire form is produced once and reused by every compatibility bridge.
    expect(result.serialized).toBe(JSON.stringify(body))
    expect(Buffer.byteLength(result.serialized, 'utf8')).toBe(result.bytes)
  })

  it('returns a serialized copy that matches the reduced body', () => {
    const messages = Array.from({ length: 10 }, (_, index) => toolMessage(index))
    const result = budgetPromptPayload(chatBody(messages), 20_000)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.serialized).toBe(JSON.stringify(result.body))
    expect(result.serialized).toContain(TOOL_RESULT_STUB)
  })

  it('stubs the oldest tool results but keeps the recent ones', () => {
    const messages = [
      { role: 'system', content: 'system prompt' },
      ...Array.from({ length: 8 }, (_, index) => toolMessage(index))
    ]
    const body = chatBody(messages)
    expect(jsonByteLength(body)).toBeGreaterThan(20_000)

    const result = budgetPromptPayload(body, 20_000)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.reduced).toBe(true)
    expect(result.reduction.toolResultsStubbed).toBeGreaterThan(0)

    const reduced = (result.body as { messages: Array<Record<string, unknown>> }).messages
    const contents = reduced.slice(1).map((message) => message.content)
    expect(contents[0]).toBe(TOOL_RESULT_STUB)
    expect(contents.at(-1)).toHaveLength(4_000)
    expect(contents.at(-2)).toHaveLength(4_000)
  })

  it('keeps the system prompt intact and clamps old user prose instead', () => {
    const messages = [
      { role: 'system', content: 'rules '.repeat(200) },
      { role: 'user', content: 'earlier '.repeat(100) },
      { role: 'assistant', content: 'earlier answer '.repeat(100) },
      { role: 'user', content: 'old '.repeat(20_000) },
      { role: 'assistant', content: 'old answer '.repeat(100) },
      { role: 'user', content: 'recent '.repeat(10) }
    ]
    const result = budgetPromptPayload(chatBody(messages), 16_000)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const reduced = (result.body as { messages: Array<Record<string, unknown>> }).messages
    expect(reduced[0].content).toBe('rules '.repeat(200))
    expect(String(reduced[3].content)).toContain('[truncated')
    expect(reduced[5].content).toBe('recent '.repeat(10))
  })

  it('drops an oversized inline image once text reduction is not enough', () => {
    const image = `data:image/png;base64,${'A'.repeat(1_600_000)}`
    const body = chatBody([
      { role: 'user', content: [{ type: 'text', text: 'look' }] },
      { role: 'user', content: [{ type: 'image_url', image_url: { url: image } }] }
    ])
    const result = budgetPromptPayload(body, 900_000)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.reduction.imagesDropped).toBe(1)
    const reduced = (result.body as { messages: Array<Record<string, unknown>> }).messages
    expect(JSON.stringify(reduced[1])).toContain(IMAGE_STUB)
    expect(JSON.stringify(reduced[1])).not.toContain('base64')
  })

  it('drops the oldest images when the inline image total exceeds its share of the request', () => {
    const image = (seed: string) => ({
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${seed.repeat(700_000)}` }
    })
    const body = chatBody([
      { role: 'user', content: [image('A')] },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: [image('B')] },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: [image('C')] }
    ])
    const result = budgetPromptPayload(body, 1_800_000)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.reduction.imagesDropped).toBe(2)
    const messages = (result.body as { messages: Array<Record<string, unknown>> }).messages
    expect(JSON.stringify(messages[0])).toContain(IMAGE_STUB)
    expect(JSON.stringify(messages[2])).toContain(IMAGE_STUB)
    expect(JSON.stringify(messages[4])).toContain('base64')
  })

  it('reports failure when a protected system prompt alone exceeds the limit', () => {
    const body = chatBody([{ role: 'system', content: 'rules '.repeat(20_000) }])
    const result = budgetPromptPayload(body, 1_000)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.bytes).toBeGreaterThan(result.limitBytes)
  })

  it('reduces Responses-style function call output', () => {
    const body = {
      model: 'gpt-5.6-sol',
      input: [
        { type: 'message', role: 'developer', content: 'rules' },
        ...Array.from({ length: 6 }, (_, index) => ({
          type: 'function_call_output',
          call_id: `call_${index}`,
          output: 'y'.repeat(4_000)
        }))
      ]
    }
    const result = budgetPromptPayload(body, 20_000)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.reduction.toolResultsStubbed).toBeGreaterThan(0)
  })
})

describe('resolvePromptPayloadLimit', () => {
  it('defaults when the env var is absent or malformed', () => {
    expect(resolvePromptPayloadLimit({})).toBe(DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES)
    expect(resolvePromptPayloadLimit({ [PROMPT_PAYLOAD_LIMIT_ENV]: 'huge' })).toBe(
      DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES
    )
  })

  it('clamps to the supported range', () => {
    expect(resolvePromptPayloadLimit({ [PROMPT_PAYLOAD_LIMIT_ENV]: '1024' })).toBe(256 * 1024)
    expect(resolvePromptPayloadLimit({ [PROMPT_PAYLOAD_LIMIT_ENV]: '999999999' })).toBe(
      12 * 1024 * 1024
    )
    expect(resolvePromptPayloadLimit({ [PROMPT_PAYLOAD_LIMIT_ENV]: '2097152' })).toBe(
      2 * 1024 * 1024
    )
  })
})

describe('transport limits', () => {
  it('keeps the default client budget below the managed gateway body limit', () => {
    expect(DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES).toBeLessThan(MANAGED_GATEWAY_BODY_LIMIT_BYTES)
    expect(MANAGED_GATEWAY_BODY_LIMIT_BYTES).toBe(16 * 1024 * 1024)
  })

  it('serializes once and reports the UTF-8 byte length', () => {
    const body = { text: '你好'.repeat(10) }
    const { serialized, bytes } = serializePromptPayload(body)
    expect(serialized).toBe(JSON.stringify(body))
    expect(bytes).toBe(Buffer.byteLength(serialized, 'utf8'))
    expect(bytes).toBeGreaterThan(serialized.length - 1)
  })

  it('uses the same actionable copy for an ingress 413', () => {
    expect(payloadTooLargeStatusMessage()).toContain('too large for the model gateway')
    expect(payloadTooLargeStatusMessage()).toContain('Start a new Session')
  })
})

describe('isSomaManagedGatewayUrl', () => {
  it('matches only the configured managed gateway origin', () => {
    expect(
      isSomaManagedGatewayUrl('https://soma.restin.top/v1/model-gateway/chat/completions', {})
    ).toBe(true)
    expect(isSomaManagedGatewayUrl('https://api.openai.com/v1/chat/completions', {})).toBe(false)
    expect(
      isSomaManagedGatewayUrl('https://gw.internal/v1/model-gateway/responses', {
        [SOMA_OPS_URL_ENV]: 'https://gw.internal/'
      })
    ).toBe(true)
    expect(isSomaManagedGatewayUrl('not a url', {})).toBe(false)
  })
})

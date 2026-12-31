import { createServer, type Server } from 'node:http'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { SOMA_MANAGED_REQUEST_MAX_OUTPUT_TOKENS } from '../../shared/soma-commerce'
import { isMediaOverflowError } from '../../shared/media-overflow'
import {
  AnthropicChatCompatibilityBridge,
  anthropicMessagesToChatCompletions,
  chatCompletionToAnthropicMessage,
  type AnthropicChatCompatibilityTarget
} from './anthropic-chat-compatibility'
import { listenForLocalRpc } from '../local-rpc-transport'

type CapturedRequest = {
  authorization?: string
  body: Record<string, unknown>
  callId?: string
  caseId?: string
  claudeSessionId?: string
  frameworkId?: string
  projectId?: string
  sessionId?: string
}

const listen = async (server: Server): Promise<string> =>
  (
    await listenForLocalRpc(server, {
      name: 'anthropic-chat-compatibility-test',
      transport: 'tcp'
    })
  ).endpoint

const close = async (server: Server): Promise<void> => {
  if (!server.listening) return
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
}

const captureRequest = (request: import('node:http').IncomingMessage): Promise<CapturedRequest> =>
  new Promise((resolve) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      resolve({
        authorization: request.headers.authorization,
        body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>,
        callId: request.headers['x-soma-call-id'] as string | undefined,
        caseId: request.headers['x-soma-case-id'] as string | undefined,
        claudeSessionId: request.headers['x-claude-code-session-id'] as string | undefined,
        frameworkId: request.headers['x-soma-framework-id'] as string | undefined,
        projectId: request.headers['x-soma-project-id'] as string | undefined,
        sessionId: request.headers['x-soma-session-id'] as string | undefined
      })
    })
  })

const anthropicRequest = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  model: 'claude-sonnet-4-5',
  max_tokens: 64,
  messages: [{ role: 'user', content: 'hello' }],
  ...overrides
})

const postMessages = (
  connection: { baseUrl: string; token: string },
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): Promise<Response> =>
  fetch(`${connection.baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${connection.token}`,
      'content-type': 'application/json',
      ...headers
    },
    body: JSON.stringify(body)
  })

const sseEventNames = (text: string): string[] =>
  [...text.matchAll(/^event: ([^\r\n]+)$/gmu)].map((match) => match[1] ?? '')

describe('Anthropic Chat compatibility protocol translation', () => {
  it('translates system, images, tools and tool results into Chat Completions', () => {
    const chat = anthropicMessagesToChatCompletions(
      {
        system: 'You are a research assistant.',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Look at this.' },
              {
                type: 'image',
                source: { type: 'base64', media_type: 'image/png', data: 'ZmFrZQ==' }
              }
            ]
          },
          {
            role: 'assistant',
            content: [
              { type: 'thinking', thinking: 'Think before searching.' },
              { type: 'text', text: 'Checking.' },
              { type: 'tool_use', id: 'toolu_1', name: 'search', input: { q: 'x' } }
            ]
          },
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: 'toolu_1',
                content: [
                  { type: 'text', text: 'found' },
                  {
                    type: 'image',
                    source: { type: 'url', url: 'https://example.test/result.png' }
                  }
                ]
              }
            ]
          }
        ],
        tools: [
          {
            name: 'search',
            description: 'Search the corpus.',
            input_schema: { type: 'object', properties: { q: { type: 'string' } } }
          }
        ],
        tool_choice: { type: 'tool', name: 'search' },
        stream: true
      },
      'deepseek-chat'
    )

    expect(chat.model).toBe('deepseek-chat')
    expect(chat.stream).toBe(true)
    expect(chat.stream_options).toEqual({ include_usage: true })
    expect(chat.tool_choice).toEqual({ type: 'function', function: { name: 'search' } })
    expect(chat.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'search',
          description: 'Search the corpus.',
          parameters: { type: 'object', properties: { q: { type: 'string' } } }
        }
      }
    ])

    const messages = chat.messages as Array<Record<string, unknown>>
    expect(messages[0]).toEqual({ role: 'system', content: 'You are a research assistant.' })
    expect(messages[1]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'Look at this.' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,ZmFrZQ==' } }
      ]
    })
    expect(messages[2]).toEqual({
      role: 'assistant',
      content: 'Checking.',
      reasoning_content: 'Think before searching.',
      tool_calls: [
        {
          id: 'toolu_1',
          type: 'function',
          function: { name: 'search', arguments: '{"q":"x"}' }
        }
      ]
    })
    expect(messages[3]).toEqual({
      role: 'tool',
      tool_call_id: 'toolu_1',
      content: 'found'
    })
    expect(messages[4]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'Tool result image(s):' },
        { type: 'image_url', image_url: { url: 'https://example.test/result.png' } }
      ]
    })
  })

  it('caps Claude Code output requests before the Soma gateway reserves credit', () => {
    expect(
      anthropicMessagesToChatCompletions(
        anthropicRequest({ max_tokens: 32_000 }),
        'deepseek-chat',
        4096
      )
    ).toMatchObject({ max_tokens: 4096 })

    // Older settings may not have a managed-model limit yet. The bridge still applies the same
    // conservative ceiling instead of forwarding Claude Code's 32K default.
    expect(
      anthropicMessagesToChatCompletions(anthropicRequest({ max_tokens: 32_000 }), 'deepseek-chat')
    ).toMatchObject({ max_tokens: 4096 })

    // Defense in depth: a stale catalog or manually tampered setting cannot exceed the Soma
    // gateway's per-call output ceiling.
    expect(
      anthropicMessagesToChatCompletions(
        anthropicRequest({ max_tokens: 40_000 }),
        'deepseek-chat',
        40_000
      )
    ).toMatchObject({ max_tokens: SOMA_MANAGED_REQUEST_MAX_OUTPUT_TOKENS })

    expect(
      anthropicMessagesToChatCompletions(anthropicRequest({ max_tokens: 1024 }), 'deepseek-chat')
    ).toMatchObject({ max_tokens: 1024 })
  })

  it('translates a Chat completion back into an Anthropic message with real usage', () => {
    const message = chatCompletionToAnthropicMessage(
      {
        id: 'chatcmpl_1',
        choices: [
          {
            message: {
              content: 'Answer',
              reasoning_content: 'Think before answering.',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'search', arguments: '{"q":"x"}' }
                }
              ]
            },
            finish_reason: 'tool_calls'
          }
        ],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          prompt_tokens_details: { cached_tokens: 2 }
        }
      },
      'deepseek-chat'
    )

    expect(message).toEqual({
      id: 'chatcmpl_1',
      type: 'message',
      role: 'assistant',
      model: 'deepseek-chat',
      content: [
        {
          type: 'thinking',
          thinking: 'Think before answering.',
          signature: expect.stringMatching(/^soma-[0-9a-f]{64}$/u)
        },
        { type: 'text', text: 'Answer' },
        { type: 'tool_use', id: 'call_1', name: 'search', input: { q: 'x' } }
      ],
      stop_reason: 'tool_use',
      stop_sequence: null,
      usage: {
        input_tokens: 8,
        output_tokens: 5,
        cache_read_input_tokens: 2
      }
    })
  })
})

describe('AnthropicChatCompatibilityBridge', () => {
  const servers: Server[] = []
  const bridges: AnthropicChatCompatibilityBridge[] = []

  afterEach(async () => {
    await Promise.all(bridges.splice(0).map((bridge) => bridge.close()))
    await Promise.all(servers.splice(0).map(close))
    vi.unstubAllEnvs()
  })

  it('uses the current Soma session for every call and never trusts client attribution', async () => {
    const requests: CapturedRequest[] = []
    const upstream = createServer((request, response) => {
      void captureRequest(request).then((captured) => {
        requests.push(captured)
        response.writeHead(200, {
          'content-type': 'application/json',
          'x-soma-reservation-id': 'reservation-1',
          'x-soma-usage-id': 'usage-1',
          'x-soma-charged-points': '17',
          'x-soma-balance-after': '983'
        })
        response.end(
          JSON.stringify({
            id: 'chatcmpl-1',
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 4, completion_tokens: 2 }
          })
        )
      })
    })
    servers.push(upstream)
    let session = 'session-a'
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${await listen(upstream)}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      maxOutputTokens: 32,
      frameworkId: 'claude-code',
      resolveCredential: async () => session,
      attribution: {
        projectId: 'project-real',
        sessionId: 'research-session-real',
        caseId: 'case-real'
      }
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const forged = {
      'x-soma-call-id': 'forged-call',
      'x-soma-project-id': 'forged-project',
      'x-soma-session-id': 'forged-session',
      'x-soma-case-id': 'forged-case',
      'x-soma-framework-id': 'forged-framework'
    }

    expect((await postMessages(connection, anthropicRequest(), forged)).status).toBe(200)
    session = 'session-b'
    expect((await postMessages(connection, anthropicRequest(), forged)).status).toBe(200)

    expect(requests.map(({ authorization }) => authorization)).toEqual([
      'Bearer session-a',
      'Bearer session-b'
    ])
    expect(requests.map(({ frameworkId }) => frameworkId)).toEqual(['claude-code', 'claude-code'])
    expect(requests.map(({ projectId }) => projectId)).toEqual(['project-real', 'project-real'])
    expect(requests.map(({ sessionId }) => sessionId)).toEqual([
      'research-session-real',
      'research-session-real'
    ])
    expect(requests.map(({ caseId }) => caseId)).toEqual(['case-real', 'case-real'])
    expect(requests.map(({ callId }) => callId)).toEqual([
      expect.stringMatching(/^[0-9a-f-]{36}$/u),
      expect.stringMatching(/^[0-9a-f-]{36}$/u)
    ])
    expect(new Set(requests.map(({ callId }) => callId)).size).toBe(2)
    expect(requests.map(({ callId }) => callId)).not.toContain('forged-call')
    expect(requests[0]?.body).toMatchObject({
      model: 'deepseek-chat',
      max_tokens: 32,
      stream: false,
      messages: [{ role: 'user', content: 'hello' }]
    })
  })

  it('round-trips hidden thinking through a tool turn for thinking-mode providers', async () => {
    const requests: CapturedRequest[] = []
    const upstream = createServer((request, response) => {
      void captureRequest(request).then((captured) => {
        requests.push(captured)
        if (requests.length === 1) {
          response.writeHead(200, { 'content-type': 'application/json' })
          response.end(
            JSON.stringify({
              id: 'chatcmpl-thinking',
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    reasoning_content: 'Inspect the dataset first.',
                    tool_calls: [
                      {
                        id: 'call-thinking',
                        type: 'function',
                        function: { name: 'inspect', arguments: '{"dataset":"gse"}' }
                      }
                    ]
                  },
                  finish_reason: 'tool_calls'
                }
              ],
              usage: { prompt_tokens: 4, completion_tokens: 2 }
            })
          )
          return
        }
        const assistant = (captured.body.messages as Array<Record<string, unknown>>).find(
          (message) => message.role === 'assistant'
        )
        if (assistant?.reasoning_content !== 'Inspect the dataset first.') {
          response.writeHead(400, { 'content-type': 'application/json' })
          response.end(
            JSON.stringify({
              error: {
                message:
                  'The `reasoning_content` in the thinking mode must be passed back to the API.'
              }
            })
          )
          return
        }
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            id: 'chatcmpl-thinking-final',
            choices: [{ message: { content: 'Dataset inspected.' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 8, completion_tokens: 3 }
          })
        )
      })
    })
    servers.push(upstream)
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${await listen(upstream)}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const user = { role: 'user', content: 'Inspect GSE144735.' }
    const first = await postMessages(connection, anthropicRequest({ messages: [user] }))
    const firstMessage = (await first.json()) as {
      content: Array<Record<string, unknown>>
    }
    expect(firstMessage.content).toEqual([
      {
        type: 'thinking',
        thinking: 'Inspect the dataset first.',
        signature: expect.stringMatching(/^soma-[0-9a-f]{64}$/u)
      },
      {
        type: 'tool_use',
        id: 'call-thinking',
        name: 'inspect',
        input: { dataset: 'gse' }
      }
    ])

    const second = await postMessages(
      connection,
      anthropicRequest({
        messages: [
          user,
          { role: 'assistant', content: firstMessage.content },
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: 'call-thinking',
                content: '26,394 cells'
              }
            ]
          }
        ]
      })
    )
    expect(second.status).toBe(200)
    expect(requests[1]?.body.messages).toContainEqual(
      expect.objectContaining({
        role: 'assistant',
        reasoning_content: 'Inspect the dataset first.',
        tool_calls: [
          expect.objectContaining({
            id: 'call-thinking',
            function: expect.objectContaining({ name: 'inspect' })
          })
        ]
      })
    )
  })

  it('reuses a managed call id only for an SDK retry of the same request', async () => {
    const callIds: string[] = []
    const upstream = createServer((request, response) => {
      void captureRequest(request).then((captured) => {
        callIds.push(String(captured.callId))
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            id: 'chatcmpl-retry',
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 4, completion_tokens: 2 }
          })
        )
      })
    })
    servers.push(upstream)
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${await listen(upstream)}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const same = anthropicRequest()
    const different = anthropicRequest({ messages: [{ role: 'user', content: 'different' }] })

    expect(
      (
        await postMessages(connection, same, {
          'x-soma-call-id': 'forged-call'
        })
      ).status
    ).toBe(200)
    expect(
      (
        await postMessages(connection, same, {
          'x-soma-call-id': 'forged-call',
          'x-stainless-retry-count': '1'
        })
      ).status
    ).toBe(200)
    expect(
      (
        await postMessages(connection, different, {
          'x-soma-call-id': 'forged-call',
          'x-stainless-retry-count': '1'
        })
      ).status
    ).toBe(200)

    expect(callIds).toHaveLength(3)
    expect(callIds[0]).toMatch(/^[0-9a-f-]{36}$/u)
    expect(callIds[1]).toBe(callIds[0])
    expect(callIds[2]).not.toBe(callIds[0])
    expect(callIds).not.toContain('forged-call')
  })

  it('attributes concurrent Claude requests from the trusted provider-session lookup', async () => {
    const requests = new Map<string, CapturedRequest>()
    const upstream = createServer((request, response) => {
      void captureRequest(request).then((captured) => {
        const messages = captured.body.messages as Array<{ content?: unknown }>
        requests.set(String(messages[0]?.content), captured)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            id: `chatcmpl-${requests.size}`,
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 1, completion_tokens: 1 }
          })
        )
      })
    })
    servers.push(upstream)
    const resolveAttribution = vi.fn(async (providerSessionId: string) => {
      if (providerSessionId === 'claude-a') {
        return { projectId: 'project-a', sessionId: 'session-a', caseId: 'case-a' }
      }
      if (providerSessionId === 'claude-b') {
        return { projectId: 'project-b', sessionId: 'session-b' }
      }
      return undefined
    })
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${await listen(upstream)}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      key: 'managed-token',
      resolveAttribution
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const forged = {
      'x-soma-project-id': 'forged-project',
      'x-soma-session-id': 'forged-session',
      'x-soma-case-id': 'forged-case'
    }

    await Promise.all([
      postMessages(
        connection,
        anthropicRequest({ messages: [{ role: 'user', content: 'request-a' }] }),
        { ...forged, 'x-claude-code-session-id': 'claude-a' }
      ),
      postMessages(
        connection,
        anthropicRequest({ messages: [{ role: 'user', content: 'request-b' }] }),
        { ...forged, 'x-claude-code-session-id': 'claude-b' }
      )
    ])
    expect(
      (
        await postMessages(
          connection,
          anthropicRequest({ messages: [{ role: 'user', content: 'request-unknown' }] }),
          { ...forged, 'x-claude-code-session-id': 'claude-unknown' }
        )
      ).status
    ).toBe(200)
    expect(
      (
        await postMessages(
          connection,
          anthropicRequest({ messages: [{ role: 'user', content: 'request-missing' }] }),
          forged
        )
      ).status
    ).toBe(200)

    expect(
      resolveAttribution.mock.calls.map(([providerSessionId]) => providerSessionId).sort()
    ).toEqual(['claude-a', 'claude-b', 'claude-unknown'])
    expect(requests.get('request-a')).toMatchObject({
      projectId: 'project-a',
      sessionId: 'session-a',
      caseId: 'case-a'
    })
    expect(requests.get('request-b')).toMatchObject({
      projectId: 'project-b',
      sessionId: 'session-b'
    })
    expect(requests.get('request-b')?.caseId).toBeUndefined()
    for (const key of ['request-unknown', 'request-missing']) {
      const request = requests.get(key)
      expect(request?.projectId).toBeUndefined()
      expect(request?.sessionId).toBeUndefined()
      expect(request?.caseId).toBeUndefined()
    }
    for (const request of requests.values()) {
      expect(request.claudeSessionId).toBeUndefined()
    }
  })

  it('falls back to static attribution only when no trusted Provider Session maps', async () => {
    const requests: CapturedRequest[] = []
    const upstream = createServer((request, response) => {
      void captureRequest(request).then((captured) => {
        requests.push(captured)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            id: 'chatcmpl-1',
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 1, completion_tokens: 1 }
          })
        )
      })
    })
    servers.push(upstream)
    const resolveAttribution = vi.fn(async () => undefined)
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${await listen(upstream)}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      key: 'managed-token',
      attribution: {
        projectId: 'project-static',
        sessionId: 'session-static',
        caseId: 'case-static'
      },
      resolveAttribution
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()

    expect(
      (
        await postMessages(connection, anthropicRequest(), {
          'x-claude-code-session-id': 'restricted-provider-session'
        })
      ).status
    ).toBe(200)

    expect(resolveAttribution).toHaveBeenCalledWith('restricted-provider-session')
    expect(requests[0]).toMatchObject({
      projectId: 'project-static',
      sessionId: 'session-static',
      caseId: 'case-static'
    })
  })

  it('translates a real Chat SSE stream into ordered Anthropic events and preserves settlement', async () => {
    let upstreamCallId: string | undefined
    const upstream = createServer((request, response) => {
      request.resume()
      request.on('end', () => {
        upstreamCallId = request.headers['x-soma-call-id'] as string | undefined
        response.writeHead(200, {
          'content-type': 'text/event-stream',
          'x-soma-reservation-id': 'reservation-stream'
        })
        response.write(
          `data: ${JSON.stringify({
            id: 'chatcmpl-stream',
            model: 'deepseek-chat',
            choices: [{ delta: { reasoning_content: 'Inspect first.' } }]
          })}\n\n`
        )
        response.write(
          `data: ${JSON.stringify({
            id: 'chatcmpl-stream',
            model: 'deepseek-chat',
            choices: [{ delta: { role: 'assistant', content: 'Hel' } }]
          })}\n\n`
        )
        response.write(
          `data: ${JSON.stringify({
            id: 'chatcmpl-stream',
            model: 'deepseek-chat',
            choices: [{ delta: { content: 'lo' } }]
          })}\n\n`
        )
        response.write(
          `data: ${JSON.stringify({
            id: 'chatcmpl-stream',
            model: 'deepseek-chat',
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: 'call-1',
                      function: { name: 'lookup', arguments: '{"q":' }
                    }
                  ]
                }
              }
            ]
          })}\n\n`
        )
        response.write(
          `data: ${JSON.stringify({
            id: 'chatcmpl-stream',
            model: 'deepseek-chat',
            choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"x"}' } }] } }]
          })}\n\n`
        )
        response.write(
          `data: ${JSON.stringify({
            id: 'chatcmpl-stream',
            model: 'deepseek-chat',
            choices: [{ delta: {}, finish_reason: 'tool_calls' }],
            usage: { prompt_tokens: 20, completion_tokens: 8 }
          })}\n\n`
        )
        response.write('data: [DONE]\n\n')
        response.end(': soma-usage {"usageId":"usage-1","chargedPoints":17,"balanceAfter":983}\n\n')
      })
    })
    servers.push(upstream)
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${await listen(upstream)}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest({ stream: true }))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-soma-reservation-id')).toBe('reservation-stream')
    const text = await response.text()
    expect(sseEventNames(text)).toEqual([
      'message_start',
      'content_block_start',
      'content_block_delta',
      'content_block_delta',
      'content_block_stop',
      'content_block_start',
      'content_block_delta',
      'content_block_delta',
      'content_block_stop',
      'content_block_start',
      'content_block_delta',
      'content_block_delta',
      'content_block_stop',
      'message_delta',
      'message_stop'
    ])
    expect(text).toContain('"type":"thinking"')
    expect(text).toContain('"type":"thinking_delta"')
    expect(text).toContain('"thinking":"Inspect first."')
    expect(text).toContain('"type":"signature_delta"')
    expect(text).toContain('"type":"tool_use"')
    expect(text).toContain('"name":"lookup"')
    expect(text).toContain('"partial_json":"{\\"q\\":"')
    expect(text).toContain('"usage":{"input_tokens":20,"output_tokens":8}')
    expect(text).toContain(
      ': soma-usage {"usageId":"usage-1","chargedPoints":17,"balanceAfter":983}'
    )
    const messageStart = text
      .split(/\r?\n\r?\n/u)
      .find((block) => block.startsWith('event: message_start'))
    expect(messageStart).toBeDefined()
    const messageStartData = JSON.parse(
      messageStart!
        .split(/\r?\n/u)
        .find((line) => line.startsWith('data: '))!
        .slice(6)
    ) as { message: { id: string } }
    expect(upstreamCallId).toMatch(/^[0-9a-f-]{36}$/u)
    expect(messageStartData.message.id).toBe(upstreamCallId)
    expect(text.indexOf(': soma-usage')).toBeLessThan(text.indexOf('event: message_stop'))
  })

  it('synthesizes a stream when the upstream returns a normal completion', async () => {
    const upstream = createServer((request, response) => {
      request.resume()
      request.on('end', () => {
        response.writeHead(200, {
          'content-type': 'application/json',
          'x-soma-charged-points': '23'
        })
        response.end(
          JSON.stringify({
            id: 'chatcmpl-json',
            choices: [{ message: { content: 'Full answer' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 6, completion_tokens: 4 }
          })
        )
      })
    })
    servers.push(upstream)
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${await listen(upstream)}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest({ stream: true }))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-soma-charged-points')).toBe('23')
    const text = await response.text()
    expect(sseEventNames(text)).toEqual([
      'message_start',
      'content_block_start',
      'content_block_delta',
      'content_block_stop',
      'message_delta',
      'message_stop'
    ])
    expect(text).toContain('"text":"Full answer"')
    expect(text).toContain('"usage":{"input_tokens":6,"output_tokens":4}')
    expect(text).not.toContain(': soma-usage')
  })

  it('fails closed without calling upstream when the Soma session is unavailable', async () => {
    const upstream = vi.fn<typeof fetch>(async () => Response.json({}))
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-chat',
      resolveCredential: async () => undefined
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, upstream)
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      type: 'error',
      error: {
        type: 'authentication_error',
        message: 'Sign in to Soma before using managed models.'
      }
    })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('clears the Soma session after an upstream authentication failure', async () => {
    const onUnauthorized = vi.fn(async () => undefined)
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-chat',
      resolveCredential: async () => 'expired-session',
      onUnauthorized
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, async () =>
      Response.json({ error: { message: 'expired' } }, { status: 401 })
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      type: 'error',
      error: { type: 'authentication_error', message: 'expired' }
    })
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('forwards the insufficient-balance code without appending balance annotations', async () => {
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, async () =>
      Response.json(
        {
          error: {
            code: 'insufficient_balance',
            message: 'The available credit balance is insufficient.',
            details: {
              requiredPoints: 257,
              balance: 179,
              reservedPoints: 0,
              availableBalance: 179
            }
          }
        },
        { status: 402 }
      )
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(402)
    expect(response.headers.get('x-soma-charged-points')).toBeNull()
    expect(response.headers.get('x-open-science-upstream-status')).toBe('402')
    expect(response.headers.get('x-should-retry')).toBe('false')
    expect(await response.json()).toEqual({
      type: 'error',
      error: {
        type: 'invalid_request_error',
        message: 'The available credit balance is insufficient.',
        code: 'insufficient_balance',
        details: {
          requiredPoints: 257,
          balance: 179,
          reservedPoints: 0,
          availableBalance: 179
        }
      }
    })
  })

  it('marks upstream failures as terminal so the agent cannot retry an unchanged request forever', async () => {
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, async () =>
      Response.json({ error: { message: 'Upstream unavailable' } }, { status: 502 })
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(502)
    expect(response.headers.get('x-should-retry')).toBe('false')
    expect(response.headers.get('x-open-science-upstream-status')).toBe('502')
    expect(await response.json()).toEqual({
      type: 'error',
      error: { type: 'api_error', message: 'Upstream unavailable' }
    })
  })

  it('allows the SDK to retry a saturated gateway that never reached an upstream', async () => {
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, async () =>
      Response.json(
        {
          error: {
            code: 'model_gateway_saturated',
            message: 'The model service is at capacity. Retry shortly.'
          }
        },
        { status: 503 }
      )
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(503)
    expect(response.headers.get('x-should-retry')).toBe('true')
    expect(response.headers.get('retry-after')).toBe('1')
    expect(response.headers.get('x-open-science-upstream-status')).toBe('503')
  })

  it('passes an upstream context-overflow rejection through so the app can compact and retry', async () => {
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-flash',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, async () =>
      Response.json(
        {
          error: {
            code: 'upstream_invalid_request',
            message:
              "The upstream model rejected the request with HTTP status 400 (context_length_exceeded): This model's maximum context length is 65536 tokens.",
            details: {
              upstreamStatus: 400,
              upstreamErrorCode: 'context_length_exceeded',
              upstreamRequestId: 'req-overflow'
            }
          }
        },
        { status: 400 }
      )
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(400)
    expect(response.headers.get('x-should-retry')).toBe('false')
    expect(response.headers.get('x-open-science-upstream-status')).toBe('400')
    const body = (await response.json()) as {
      type: string
      error: { type: string; message: string; code?: string; details?: unknown }
    }
    expect(body.type).toBe('error')
    expect(body.error.type).toBe('invalid_request_error')
    expect(body.error.message).toContain('maximum context length')
    expect(body.error.message).toContain('context_length_exceeded')
    expect(isMediaOverflowError(body.error.message)).toBe(true)
  })

  it('keeps the upstream detail when an upstream 413 is actionable', async () => {
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-flash',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, async () =>
      Response.json(
        {
          error: {
            code: 'upstream_request_too_large',
            message:
              'The upstream model rejected the request with HTTP status 413: Request too large',
            details: { upstreamStatus: 413 }
          }
        },
        { status: 413 }
      )
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(400)
    expect(response.headers.get('x-open-science-upstream-status')).toBe('413')
    expect(response.headers.get('x-should-retry')).toBe('false')
    const body = (await response.json()) as { error: { message: string } }
    expect(body.error.message).toContain('too large for the model gateway')
    expect(body.error.message).toContain('Request too large')
    expect(isMediaOverflowError(body.error.message)).toBe(true)
  })

  it('allows the SDK to retry a rate-limited request after Retry-After', async () => {
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-chat',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, async () =>
      Response.json(
        { error: { code: 'model_gateway_user_limit', message: 'Retry shortly' } },
        { status: 429, headers: { 'retry-after': '1' } }
      )
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await postMessages(connection, anthropicRequest())

    expect(response.status).toBe(429)
    expect(response.headers.get('x-should-retry')).toBe('true')
    expect(response.headers.get('retry-after')).toBe('1')
    expect(response.headers.get('x-open-science-upstream-status')).toBe('429')
    expect(await response.json()).toEqual({
      type: 'error',
      error: { type: 'rate_limit_error', message: 'Retry shortly' }
    })
  })

  it('counts input tokens locally without calling upstream', async () => {
    const upstream = vi.fn<typeof fetch>(async () => Response.json({}))
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'deepseek-chat',
      resolveCredential: async () => {
        throw new Error('count_tokens must not resolve an upstream credential')
      }
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id, upstream)
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await fetch(`${connection.baseUrl}/v1/messages/count_tokens`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(anthropicRequest())
    })

    expect(response.status).toBe(200)
    const body = (await response.json()) as { input_tokens: number }
    expect(body.input_tokens).toBeGreaterThan(0)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('rejects an oversized managed-gateway request with an actionable 413 without calling upstream', async () => {
    const requests: CapturedRequest[] = []
    const upstream = createServer((request, response) => {
      void captureRequest(request).then((captured) => {
        requests.push(captured)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            id: 'chatcmpl-1',
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 4, completion_tokens: 2 }
          })
        )
      })
    })
    servers.push(upstream)
    const origin = await listen(upstream)
    vi.stubEnv('SOMA_OPS_URL', origin)
    vi.stubEnv('OPEN_SCIENCE_PROMPT_PAYLOAD_LIMIT_BYTES', String(256 * 1024))
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${origin}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      maxOutputTokens: 32,
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    // A system prompt is never trimmed, so this payload cannot be reduced under the limit.
    const huge = anthropicRequest({ system: 'x'.repeat(400_000) })

    const response = await postMessages(connection, huge)

    expect(response.status).toBe(413)
    const body = (await response.json()) as {
      type: string
      error: { type: string; message: string }
    }
    expect(body.type).toBe('error')
    expect(body.error.type).toBe('invalid_request_error')
    expect(body.error.message).toContain('too large for the model gateway')
    expect(body.error.message).toContain('Start a new Session')
    expect(requests).toHaveLength(0)
  })

  it('never truncates a self-hosted provider request to fit the managed-gateway budget', async () => {
    const requests: CapturedRequest[] = []
    const upstream = createServer((request, response) => {
      void captureRequest(request).then((captured) => {
        requests.push(captured)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            id: 'chatcmpl-1',
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 4, completion_tokens: 2 }
          })
        )
      })
    })
    servers.push(upstream)
    const origin = await listen(upstream)
    vi.stubEnv('SOMA_OPS_URL', 'https://ops.example.test')
    vi.stubEnv('OPEN_SCIENCE_PROMPT_PAYLOAD_LIMIT_BYTES', String(256 * 1024))
    const target: AnthropicChatCompatibilityTarget = {
      id: 'self-hosted/model-a',
      endpoint: `${origin}/v1/chat/completions`,
      model: 'deepseek-chat',
      maxOutputTokens: 32,
      resolveCredential: async () => 'provider-key'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const hugeText = 'y'.repeat(400_000)

    const response = await postMessages(
      connection,
      anthropicRequest({ messages: [{ role: 'user', content: hugeText }] })
    )

    expect(response.status).toBe(200)
    expect(requests).toHaveLength(1)
    expect(requests[0]?.body.messages).toEqual([{ role: 'user', content: hugeText }])
  })

  it('turns a non-JSON ingress 413 into the actionable payload message', async () => {
    const upstream = createServer((request, response) => {
      void captureRequest(request).then(() => {
        response.writeHead(413, { 'content-type': 'text/html; charset=utf-8' })
        response.end('<html><body><h1>413 Request Entity Too Large</h1></body></html>')
      })
    })
    servers.push(upstream)
    const origin = await listen(upstream)
    vi.stubEnv('SOMA_OPS_URL', origin)
    const target: AnthropicChatCompatibilityTarget = {
      id: 'soma-managed/model-a',
      endpoint: `${origin}/v1/model-gateway/chat/completions`,
      model: 'deepseek-chat',
      maxOutputTokens: 32,
      resolveCredential: async () => 'session-a'
    }
    const bridge = new AnthropicChatCompatibilityBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()

    const response = await postMessages(connection, anthropicRequest())

    expect(response.headers.get('x-open-science-upstream-status')).toBe('413')
    expect(response.headers.get('x-should-retry')).toBe('false')
    const body = (await response.json()) as { error: { message: string } }
    expect(body.error.message).toContain('too large for the model gateway')
    expect(body.error.message).not.toContain('<html')
  })
})

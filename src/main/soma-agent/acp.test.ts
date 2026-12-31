import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import * as acp from '@agentclientprotocol/sdk'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ACP_STEERING_METHOD } from '../acp/native-follow-up'
import { ACP_MODEL_CALL_USAGE_META_KEY, ACP_MODEL_TURN_COUNT_META_KEY } from '../../shared/acp'
import {
  createSomaAgentAcpApp,
  SOMA_AGENT_AUTH_METHOD,
  SOMA_AGENT_EPHEMERAL_SESSION,
  SOMA_AGENT_OWNER,
  SOMA_AGENT_TOOL_LESS
} from './acp'

const cleanup: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close()
})

const sse = (events: readonly unknown[]): string =>
  events.map((event) => `data: ${JSON.stringify(event)}\r\n\r\n`).join('') + 'data: [DONE]\r\n\r\n'

const textResponse = (text: string): string =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: text },
          finish_reason: null
        }
      ]
    },
    {
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 8, completion_tokens: 3 }
    }
  ])

const textResponseWithUsage = (text: string, usage: Record<string, unknown>): string =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: text },
          finish_reason: null
        }
      ]
    },
    {
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage
    }
  ])

const emptyResponse = (usage: Record<string, unknown>): string =>
  sse([
    {
      choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }]
    },
    {
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage
    }
  ])

const toolResponseWithUsage = (
  name: string,
  args: unknown,
  usage: Record<string, unknown>
): string =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                index: 0,
                id: 'tool-call-1',
                type: 'function',
                function: { name, arguments: JSON.stringify(args) }
              }
            ]
          },
          finish_reason: null
        }
      ]
    },
    {
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: '' },
          finish_reason: 'tool_calls'
        }
      ],
      usage
    }
  ])

const toolResponse = (name: string, args: unknown): string =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                index: 0,
                id: 'tool-call-1',
                type: 'function',
                function: { name, arguments: JSON.stringify(args) }
              }
            ]
          },
          finish_reason: null
        }
      ]
    },
    {
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: '' },
          finish_reason: 'tool_calls'
        }
      ]
    }
  ])

const reasoningLengthResponse = (reasoning = 'Still planning internally.'): string =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: {
            role: 'assistant',
            content: null,
            reasoning_content: reasoning
          },
          finish_reason: null
        }
      ]
    },
    {
      choices: [{ index: 0, delta: {}, finish_reason: 'length' }],
      usage: { prompt_tokens: 8, completion_tokens: 32_768 }
    }
  ])

const partialLengthResponse = (text: string): string =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: text },
          finish_reason: null
        }
      ]
    },
    {
      choices: [{ index: 0, delta: {}, finish_reason: 'length' }],
      usage: { prompt_tokens: 8, completion_tokens: 32_768 }
    }
  ])

const modelServer = async (
  respond: (
    requestBody: Record<string, unknown>,
    response: ServerResponse,
    requestHeaders: Record<string, string | string[] | undefined>
  ) => void
): Promise<string> => {
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache'
    })
    respond(body, response, request.headers)
    response.end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanup.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      })
  )
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat/completions`
}

const mcpServer = async (): Promise<{ config: acp.McpServer; calls: string[] }> => {
  const calls: string[] = []
  const http = createServer(async (request, response) => {
    const server = new Server({ name: 'managed', version: '1' }, { capabilities: { tools: {} } })
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'append',
          description: 'Append a receipt',
          inputSchema: {
            type: 'object',
            properties: { value: { type: 'integer' } },
            required: ['value'],
            additionalProperties: false
          }
        }
      ]
    }))
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
      calls.push(params.name)
      return { content: [{ type: 'text', text: `recorded:${String(params.arguments?.value)}` }] }
    })
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    response.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(request, response)
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  cleanup.push(
    () =>
      new Promise<void>((resolve) => {
        http.closeAllConnections()
        http.close(() => resolve())
      })
  )
  return {
    calls,
    config: {
      type: 'http',
      name: 'managed',
      url: `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`,
      headers: []
    }
  }
}

const blockingMcpServer = async (): Promise<{
  config: acp.McpServer
  calls: string[]
  release(): void
}> => {
  const calls: string[] = []
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const http = createServer(async (request, response) => {
    const server = new Server({ name: 'managed', version: '1' }, { capabilities: { tools: {} } })
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'append',
          description: 'Perform a side effect that never settles before helper loss',
          inputSchema: {
            type: 'object',
            properties: { value: { type: 'integer' } },
            required: ['value'],
            additionalProperties: false
          }
        }
      ]
    }))
    server.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
      calls.push(params.name)
      await new Promise<void>((_resolve, reject) => {
        if (extra.signal.aborted) {
          reject(new Error('cancelled'))
          return
        }
        const abort = (): void => reject(new Error('cancelled'))
        extra.signal.addEventListener('abort', abort, { once: true })
        void gate.then(() => {
          extra.signal.removeEventListener('abort', abort)
          _resolve()
        })
      })
      return { content: [{ type: 'text', text: 'released' }] }
    })
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    response.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(request, response)
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  cleanup.push(
    () =>
      new Promise<void>((resolve) => {
        http.closeAllConnections()
        http.close(() => resolve())
      })
  )
  return {
    calls,
    release,
    config: {
      type: 'http',
      name: 'managed',
      url: `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`,
      headers: []
    }
  }
}

const connectAgent = async (
  directory: string
): Promise<
  Readonly<{
    connection: acp.ClientConnection
    updates: acp.SessionNotification[]
    approvals: acp.RequestPermissionRequest[]
    owner: ReturnType<typeof createSomaAgentAcpApp>
  }>
> => {
  const owner = createSomaAgentAcpApp(directory)
  const updates: acp.SessionNotification[] = []
  const approvals: acp.RequestPermissionRequest[] = []
  const connection = acp
    .client({ name: 'host-test' })
    .onNotification(acp.methods.client.session.update, (context) => {
      updates.push(context.params)
    })
    .onRequest(acp.methods.client.session.requestPermission, async (context) => {
      approvals.push(context.params)
      return { outcome: { outcome: 'selected', optionId: 'allow' } }
    })
    .connect(owner.app)
  cleanup.push(async () => {
    connection.close()
    await owner.dispose()
  })
  return { connection, updates, approvals, owner }
}

const authenticate = (
  connection: acp.ClientConnection,
  endpoint: string,
  config: Record<string, unknown> = {}
): Promise<unknown> =>
  connection.agent.request(acp.methods.agent.authenticate, {
    methodId: SOMA_AGENT_AUTH_METHOD,
    _meta: {
      'soma-agent': {
        protocol: 'chat-completions',
        endpoint,
        token: 'local-token',
        model: 'test-model',
        ...config
      }
    }
  })

describe('Soma Agent ACP runtime', () => {
  it('publishes streamed text through ACP for a host session', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    let providerSessionIdHeader: string | string[] | undefined
    const endpoint = await modelServer((_body, response, headers) => {
      providerSessionIdHeader = headers['x-soma-agent-session-id']
      response.write(textResponse('Soma ACP ready'))
    })
    const { connection, updates } = await connectAgent(directory)
    const initialized = await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    expect(initialized.agentInfo).toEqual({ name: 'soma-agent', version: '0.1.0' })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Confirm readiness.' }]
    })
    expect(response.stopReason).toBe('end_turn')
    expect(providerSessionIdHeader).toBe(sessionId)
    expect(
      updates.some(
        ({ update }) =>
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text' &&
          update.content.text === 'Soma ACP ready'
      )
    ).toBe(true)
    await connection.agent.request(acp.methods.agent.session.close, { sessionId })
  })

  it('returns whole-turn usage and exact per-call attribution', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    let calls = 0
    const endpoint = await modelServer((_body, response) => {
      calls += 1
      if (calls === 1) {
        response.write(
          toolResponseWithUsage(
            'unavailable_managed_tool',
            {},
            {
              prompt_tokens: 10,
              completion_tokens: 2,
              prompt_tokens_details: { cached_tokens: 4 }
            }
          )
        )
        return
      }
      response.write(
        textResponseWithUsage('Usage accounted.', {
          prompt_tokens: 20,
          completion_tokens: 3,
          prompt_tokens_details: { cached_tokens: 8 }
        })
      )
    })
    const { connection, updates } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })

    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Account for every model call.' }]
    })

    expect(calls).toBe(2)
    expect(response).toMatchObject({
      stopReason: 'end_turn',
      usage: {
        totalTokens: 35,
        inputTokens: 18,
        outputTokens: 5,
        cachedReadTokens: 12,
        cachedWriteTokens: 0
      },
      _meta: {
        [ACP_MODEL_TURN_COUNT_META_KEY]: 2,
        [ACP_MODEL_CALL_USAGE_META_KEY]: [
          {
            inputTokens: 6,
            cachedReadTokens: 4,
            cachedWriteTokens: 0,
            outputTokens: 2
          },
          {
            inputTokens: 12,
            cachedReadTokens: 8,
            cachedWriteTokens: 0,
            outputTokens: 3
          }
        ]
      }
    })
    expect(
      updates.flatMap(({ update }) =>
        update.sessionUpdate === 'usage_update' ? [update.used] : []
      )
    ).toEqual([10, 20])
  })

  it('keeps automatic compaction usage out of the user turn ledger', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    let compactionCalls = 0
    let mainCalls = 0
    const endpoint = await modelServer((body, response) => {
      if (JSON.stringify(body).includes('Create a compact continuation checkpoint')) {
        compactionCalls += 1
        response.write(
          textResponseWithUsage(
            [
              '## Goal',
              'Continue the research task.',
              '## Progress',
              'The first turn completed.',
              '## Evidence',
              'The test provider returned the first answer.',
              '## Next',
              'Answer the second turn.'
            ].join('\n'),
            {
              prompt_tokens: 3000,
              completion_tokens: 80
            }
          )
        )
        return
      }
      mainCalls += 1
      response.write(
        textResponseWithUsage(
          mainCalls === 1 ? 'Finished the first turn.' : 'Answer after compaction.',
          {
            prompt_tokens: mainCalls === 1 ? 2200 : 100,
            completion_tokens: mainCalls === 1 ? 500 : 20
          }
        )
      )
    })
    const { connection, updates } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint, { contextWindow: 4096 })
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })

    await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'first '.repeat(900) }]
    })
    updates.length = 0
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'second '.repeat(350) }]
    })

    expect(compactionCalls).toBe(1)
    expect(mainCalls).toBe(2)
    expect(response).toMatchObject({
      stopReason: 'end_turn',
      usage: {
        totalTokens: 120,
        inputTokens: 100,
        outputTokens: 20,
        cachedReadTokens: 0,
        cachedWriteTokens: 0
      },
      _meta: {
        [ACP_MODEL_TURN_COUNT_META_KEY]: 1,
        [ACP_MODEL_CALL_USAGE_META_KEY]: [
          {
            inputTokens: 100,
            cachedReadTokens: 0,
            cachedWriteTokens: 0,
            outputTokens: 20
          }
        ]
      }
    })
    expect(
      updates.flatMap(({ update }) =>
        update.sessionUpdate === 'usage_update' ? [update.used] : []
      )
    ).toEqual([100])
  })

  it('recovers once from a silent normal stop', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const requests: Record<string, unknown>[] = []
    const endpoint = await modelServer((body, response) => {
      requests.push(body)
      response.write(
        requests.length === 1
          ? emptyResponse({ prompt_tokens: 5, completion_tokens: 0 })
          : textResponseWithUsage('Recovered answer.', {
              prompt_tokens: 7,
              completion_tokens: 2
            })
      )
    })
    const { connection, updates } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })

    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Answer the research question.' }]
    })

    expect(response).toMatchObject({
      stopReason: 'end_turn',
      usage: { totalTokens: 14, inputTokens: 12, outputTokens: 2 }
    })
    expect(requests).toHaveLength(2)
    expect(JSON.stringify(requests[1]?.messages)).toContain(
      'previous response ended without a user-visible answer or tool call'
    )
    expect(
      updates.some(
        ({ update }) =>
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text' &&
          update.content.text === 'Recovered answer.'
      )
    ).toBe(true)
  })

  it('reports refusal when the bounded empty-completion recovery is also silent', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    let calls = 0
    const endpoint = await modelServer((_body, response) => {
      calls += 1
      response.write(
        emptyResponse({
          prompt_tokens: 5,
          completion_tokens: 0
        })
      )
    })
    const { connection, updates } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })

    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Answer the research question.' }]
    })

    expect(calls).toBe(2)
    expect(response).toMatchObject({
      stopReason: 'refusal',
      usage: { totalTokens: 10, inputTokens: 10, outputTokens: 0 }
    })
    expect(updates.some(({ update }) => update.sessionUpdate === 'agent_message_chunk')).toBe(false)
  })

  it('recovers once when hidden reasoning consumes the output limit', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const requests: Record<string, unknown>[] = []
    const endpoint = await modelServer((body, response) => {
      requests.push(body)
      response.write(
        requests.length === 1 ? reasoningLengthResponse() : textResponse('Recovered answer')
      )
    })
    const { connection, updates } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint, { maxOutputTokens: 32_768 })
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Plan a complex task.' }]
    })

    expect(response.stopReason).toBe('end_turn')
    expect(requests).toHaveLength(2)
    expect(requests[0]?.max_tokens).toBe(32_768)
    expect(JSON.stringify(requests[1]?.messages)).toContain(
      'previous response hit the output-token limit'
    )
    expect(
      updates.some(
        ({ update }) =>
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text' &&
          update.content.text === 'Recovered answer'
      )
    ).toBe(true)
  })

  it('classifies an unrecovered output-limit stop as max_tokens', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    let calls = 0
    const endpoint = await modelServer((_body, response) => {
      calls += 1
      response.write(reasoningLengthResponse())
    })
    const { connection } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint, { maxOutputTokens: 32_768 })
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Plan a complex task.' }]
    })

    expect(response.stopReason).toBe('max_tokens')
    expect(calls).toBe(2)
  })

  it('reports max_tokens without replaying partial visible output', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    let calls = 0
    const endpoint = await modelServer((_body, response) => {
      calls += 1
      response.write(partialLengthResponse('Partial answer'))
    })
    const { connection, updates } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint, { maxOutputTokens: 32_768 })
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: []
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Write a long answer.' }]
    })

    expect(response.stopReason).toBe('max_tokens')
    expect(calls).toBe(1)
    expect(
      updates.some(
        ({ update }) =>
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text' &&
          update.content.text === 'Partial answer'
      )
    ).toBe(true)
  })

  it('continues one step-limited segment automatically when the tool made progress', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const mcp = await mcpServer()
    let calls = 0
    const endpoint = await modelServer((_body, response) => {
      calls += 1
      response.write(
        calls === 1
          ? toolResponse('mcp__managed__append', { value: 9 })
          : textResponse('Continuation complete.')
      )
    })
    const { connection, updates } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint, { maxSteps: 1 })
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [mcp.config]
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Complete a long tool workflow.' }]
    })

    expect(response.stopReason).toBe('end_turn')
    expect(calls).toBe(2)
    expect(mcp.calls).toEqual(['append'])
    expect(
      updates.some(
        ({ update }) =>
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text' &&
          update.content.text === 'Continuation complete.'
      )
    ).toBe(true)
  })

  it('reports max_turn_requests after the bounded automatic segment still makes no completion', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const mcp = await mcpServer()
    let calls = 0
    const endpoint = await modelServer((_body, response) => {
      calls += 1
      response.write(toolResponse('mcp__managed__append', { value: calls }))
    })
    const { connection } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint, { maxSteps: 1 })
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [mcp.config]
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Do not finish.' }]
    })

    expect(response.stopReason).toBe('max_turn_requests')
    expect(calls).toBe(2)
    expect(mcp.calls).toEqual(['append', 'append'])
  })

  it('bridges an authorized HTTP MCP tool call through the ACP permission request', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const mcp = await mcpServer()
    let call = 0
    const endpoint = await modelServer((body, response) => {
      call += 1
      if (call === 1) {
        expect(JSON.stringify(body.tools)).toContain('mcp__managed__append')
        response.write(toolResponse('mcp__managed__append', { value: 7 }))
      } else {
        expect(JSON.stringify(body.messages)).toContain('recorded:7')
        response.write(textResponse('Tool receipt confirmed.'))
      }
    })
    const { connection, updates, approvals } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [mcp.config]
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Use the append tool.' }]
    })

    expect(response.stopReason).toBe('end_turn')
    expect(approvals).toHaveLength(1)
    expect(approvals[0]?.toolCall.title).toBe('mcp__managed__append')
    expect(mcp.calls).toEqual(['append'])
    expect(
      updates.some(
        ({ update }) =>
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text' &&
          update.content.text === 'Tool receipt confirmed.'
      )
    ).toBe(true)
  })

  it('advertises and injects a follow-up into the active run without replacing its turn', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const mcp = await blockingMcpServer()
    let modelCall = 0
    const endpoint = await modelServer((body, response) => {
      modelCall += 1
      if (modelCall === 1) {
        response.write(toolResponse('mcp__managed__append', { value: 3 }))
        return
      }
      expect(JSON.stringify(body.messages)).toContain('Focus on the next step.')
      response.write(textResponse('Steered response'))
    })
    const { connection } = await connectAgent(directory)
    const initialized = await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    expect(initialized._meta).toMatchObject({ steering: { supported: true } })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [mcp.config]
    })
    const prompt = connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Use the append tool.' }]
    })
    await vi.waitFor(() => expect(mcp.calls).toEqual(['append']))
    const steering = connection.agent.request(ACP_STEERING_METHOD, {
      sessionId,
      prompt: [{ type: 'text', text: 'Focus on the next step.' }],
      _meta: { steering: { idleBehavior: 'promptRequired' } }
    })
    await new Promise((resolve) => setTimeout(resolve, 25))
    mcp.release()

    await expect(steering).resolves.toEqual({ outcome: 'injected' })
    await expect(prompt).resolves.toMatchObject({ stopReason: 'end_turn' })
    expect(modelCall).toBe(2)
  })

  it('does not replay an interrupted side effect after ACP resume', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const mcp = await blockingMcpServer()
    let modelCall = 0
    const endpoint = await modelServer((body, response) => {
      modelCall += 1
      if (modelCall === 1) {
        response.write(toolResponse('mcp__managed__append', { value: 7 }))
        return
      }
      expect(JSON.stringify(body.messages)).toContain('unverified')
      response.write(textResponse('Resumed without replaying the side effect.'))
    })

    const first = await connectAgent(directory)
    await first.connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(first.connection, endpoint)
    const { sessionId } = await first.connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [mcp.config]
    })
    const interrupted = first.connection.agent
      .request(acp.methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: 'text', text: 'Run the side effect.' }]
      })
      .catch((error: unknown) => error)
    await vi.waitFor(() => expect(mcp.calls).toEqual(['append']))
    first.connection.close()
    await first.owner.dispose()
    await interrupted

    const resumed = await connectAgent(directory)
    await resumed.connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(resumed.connection, endpoint)
    await resumed.connection.agent.request(acp.methods.agent.session.resume, {
      sessionId,
      cwd: directory,
      mcpServers: [mcp.config]
    })
    const response = await resumed.connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Continue without repeating it.' }]
    })

    expect(response.stopReason).toBe('end_turn')
    expect(mcp.calls).toEqual(['append'])
    expect(modelCall).toBe(2)
  })

  it('keeps ephemeral sessions out of durable storage and refuses resume or owner binding', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    const endpoint = await modelServer((_body, response) => {
      response.write(textResponse('Ephemeral response'))
    })
    const { connection } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [],
      _meta: { [SOMA_AGENT_EPHEMERAL_SESSION]: true }
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Answer without persistence.' }]
    })
    expect(response.stopReason).toBe('end_turn')
    await connection.agent.request(acp.methods.agent.session.close, { sessionId })
    await expect(
      connection.agent.request(acp.methods.agent.session.resume, {
        sessionId,
        cwd: directory,
        mcpServers: [],
        _meta: { [SOMA_AGENT_EPHEMERAL_SESSION]: true }
      })
    ).rejects.toThrow('Ephemeral sessions cannot')
    await expect(
      connection.agent.request(acp.methods.agent.session.new, {
        cwd: directory,
        mcpServers: [],
        _meta: {
          [SOMA_AGENT_EPHEMERAL_SESSION]: true,
          [SOMA_AGENT_OWNER]: { projectId: 'project-1' }
        }
      })
    ).rejects.toThrow('Ephemeral sessions cannot')
  })

  it('removes every model tool in tool-less sessions and rejects attached MCP servers', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    let requestBody: Record<string, unknown> | undefined
    const endpoint = await modelServer((body, response) => {
      requestBody = body
      response.write(textResponse('Tool-less response'))
    })
    const mcp = await mcpServer()
    const { connection } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint)
    await expect(
      connection.agent.request(acp.methods.agent.session.new, {
        cwd: directory,
        mcpServers: [mcp.config],
        _meta: { [SOMA_AGENT_TOOL_LESS]: true }
      })
    ).rejects.toThrow('Tool-less sessions cannot attach MCP servers')

    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [],
      _meta: { [SOMA_AGENT_TOOL_LESS]: true }
    })
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Answer without tools.' }]
    })
    expect(response.stopReason).toBe('end_turn')
    expect((requestBody?.tools as unknown[] | undefined)?.length ?? 0).toBe(0)
  })

  it('binds resumed sessions to the original cwd and owner', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-acp-'))
    const other = await mkdtemp(join(tmpdir(), 'soma-agent-acp-other-'))
    cleanup.push(
      () => rm(directory, { recursive: true, force: true }),
      () => rm(other, { recursive: true, force: true })
    )
    const endpoint = await modelServer((_body, response) => {
      response.write(textResponse('Binding response'))
    })
    const { connection } = await connectAgent(directory)
    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {}
    })
    await authenticate(connection, endpoint)
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: directory,
      mcpServers: [],
      _meta: { [SOMA_AGENT_OWNER]: { projectId: 'project-1' } }
    })
    await connection.agent.request(acp.methods.agent.session.close, { sessionId })

    await expect(
      connection.agent.request(acp.methods.agent.session.resume, {
        sessionId,
        cwd: other,
        mcpServers: [],
        _meta: { [SOMA_AGENT_OWNER]: { projectId: 'project-1', sessionId } }
      })
    ).rejects.toThrow('resume identity mismatch')
    await expect(
      connection.agent.request(acp.methods.agent.session.resume, {
        sessionId,
        cwd: directory,
        mcpServers: [],
        _meta: { [SOMA_AGENT_OWNER]: { projectId: 'project-2', sessionId } }
      })
    ).rejects.toThrow('resume owner mismatch')
    await expect(
      connection.agent.request(acp.methods.agent.session.resume, {
        sessionId,
        cwd: directory,
        mcpServers: [],
        _meta: { [SOMA_AGENT_OWNER]: { projectId: 'project-1', sessionId } }
      })
    ).resolves.toMatchObject({
      modes: { currentModeId: 'default' }
    })
  })
})

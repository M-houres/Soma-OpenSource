import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { AgentContext } from '@agentclientprotocol/sdk'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { AgentSession, PendingTool } from '@aipoch/agent-harness'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { connectSomaAgentMcp } from './mcp'
import { SomaAgentToolReceipts } from './tool-receipts'

const cleanup: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close()
})

const startMcpServer = async (): Promise<{
  config: {
    type: 'http'
    name: string
    url: string
    headers: []
  }
  calls: Array<{ name: string; arguments: Record<string, unknown> | undefined }>
}> => {
  const calls: Array<{ name: string; arguments: Record<string, unknown> | undefined }> = []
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
      calls.push({ name: params.name, arguments: params.arguments })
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

const connect = async (root: string) => {
  const mcp = await startMcpServer()
  const receipts = new SomaAgentToolReceipts(join(root, 'tool-receipts'))
  const connection = await connectSomaAgentMcp({
    servers: [mcp.config],
    sessionId: 'session-1',
    context: {} as AgentContext,
    signal: new AbortController().signal,
    receipts
  })
  cleanup.push(() => connection.close())
  return { mcp, receipts, connection }
}

describe('Soma Agent MCP receipts', () => {
  it('claims each invocation once and recovers the persisted result without replay', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-agent-mcp-'))
    cleanup.push(() => rm(root, { recursive: true, force: true }))
    const { mcp, connection } = await connect(root)
    const tool = connection.tools[0]!
    const toolContext = {
      sessionId: 'session-1',
      runId: 'run-1',
      invocationId: 'message-1/call-1',
      signal: new AbortController().signal,
      update: vi.fn()
    }

    const result = await tool.execute({ value: 11 }, toolContext)
    expect(result).toMatchObject({
      content: [{ type: 'text', text: 'recorded:11' }]
    })
    expect(mcp.calls).toEqual([{ name: 'append', arguments: { value: 11 } }])

    await expect(tool.execute({ value: 11 }, toolContext)).rejects.toMatchObject({
      code: 'EEXIST'
    })
    expect(mcp.calls).toHaveLength(1)

    const pending: PendingTool = {
      invocationId: toolContext.invocationId,
      call: {
        id: 'call-1',
        name: tool.name,
        arguments: { value: 11 }
      },
      definition: {
        name: tool.name,
        version: tool.version,
        description: tool.description,
        parameters: tool.parameters
      },
      status: 'unknown'
    }
    const recovered = await connection.recoverTool(pending, new AbortController().signal)
    expect(recovered).toMatchObject({
      content: [{ type: 'text', text: 'recorded:11' }]
    })
    expect(mcp.calls).toHaveLength(1)

    const reconcile = vi.fn(async () => undefined)
    const session = {
      inspect: async () => ({
        sessionId: 'session-1',
        revision: 2,
        pending: [pending],
        requestCount: 1,
        requests: []
      }),
      reconcile
    } as unknown as AgentSession
    await connection.reconcile(session)
    expect(reconcile).toHaveBeenCalledOnce()
    expect(reconcile).toHaveBeenCalledWith(pending.invocationId, recovered)
  })

  it('leaves an unstarted invocation unknown when no completed receipt exists', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-agent-mcp-'))
    cleanup.push(() => rm(root, { recursive: true, force: true }))
    const { connection } = await connect(root)
    const tool = connection.tools[0]!
    const pending: PendingTool = {
      invocationId: 'message-1/missing',
      call: {
        id: 'missing',
        name: tool.name,
        arguments: { value: 99 }
      },
      definition: {
        name: tool.name,
        version: tool.version,
        description: tool.description,
        parameters: tool.parameters
      },
      status: 'unknown'
    }
    await expect(
      connection.recoverTool(pending, new AbortController().signal)
    ).resolves.toBeUndefined()
  })
})

import { createHash } from 'node:crypto'

import type {
  AgentContext,
  McpServer,
  RequestPermissionRequest,
  RequestPermissionResponse
} from '@agentclientprotocol/sdk'
import { methods } from '@agentclientprotocol/sdk'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import type { AgentSession, AgentTool, Json, PendingTool, ToolResult } from '@aipoch/agent-harness'
import { loadMcpTools, mcpToolResult } from '@aipoch/agent-harness/mcp'

import type { SomaAgentToolReceipts } from './tool-receipts'

const MCP_TOOL_NAME_MAX_LENGTH = 64

export type SomaAgentMcpConnection = Readonly<{
  tools: readonly AgentTool[]
  toolNames: ReadonlyMap<string, string>
  hasPendingPermission(): boolean
  recoverTool(pending: PendingTool, signal: AbortSignal): Promise<ToolResult | undefined>
  reconcile(session: AgentSession): Promise<void>
  close(): Promise<void>
}>

const canonicalToolName = (serverName: string, toolName: string): string => {
  const server = serverName.replace(/[^a-zA-Z0-9_]/g, '_')
  const canonical = `mcp__${server}__${toolName}`
  return canonical.length <= MCP_TOOL_NAME_MAX_LENGTH
    ? canonical
    : `${canonical.slice(0, 47)}_${createHash('sha256').update(canonical).digest('hex').slice(0, 16)}`
}

const assertLocalOrHttpsMcpEndpoint = (url: URL): void => {
  if (url.username || url.password || url.hash) throw new Error('Invalid MCP endpoint')
  if (
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
  ) {
    return
  }
  throw new Error('Soma Agent only accepts HTTPS or loopback HTTP MCP endpoints.')
}

export const connectSomaAgentMcp = async (input: {
  servers: readonly McpServer[]
  sessionId: string
  context: AgentContext
  signal: AbortSignal
  receipts?: SomaAgentToolReceipts
  receiptScope?: string
}): Promise<SomaAgentMcpConnection> => {
  const receiptScope = input.receiptScope ?? input.sessionId
  const clients: Client[] = []
  const tools: AgentTool[] = []
  const toolNames = new Map<string, string>()
  let pendingPermissions = 0
  const requestPermission = async (
    request: RequestPermissionRequest,
    signal: AbortSignal
  ): Promise<RequestPermissionResponse> => {
    pendingPermissions += 1
    try {
      return await input.context.request(methods.client.session.requestPermission, request, {
        cancellationSignal: signal
      })
    } finally {
      pendingPermissions -= 1
    }
  }
  const recoveries = new Map<
    string,
    (pending: PendingTool, signal: AbortSignal) => Promise<ToolResult | undefined>
  >()
  const recoverTool = async (
    pending: PendingTool,
    signal: AbortSignal
  ): Promise<ToolResult | undefined> => recoveries.get(pending.call.name)?.(pending, signal)
  const close = async (): Promise<void> => {
    const results = await Promise.allSettled(clients.map((client) => client.close()))
    const errors = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason] : []
    )
    if (errors.length) throw new AggregateError(errors, 'Soma Agent MCP cleanup failed')
  }

  try {
    for (const server of input.servers) {
      input.signal.throwIfAborted()
      const client = new Client({ name: 'soma-agent', version: '0.1.0' })
      clients.push(client)
      if ('type' in server) {
        if (server.type !== 'http') {
          throw new Error(`Unsupported Soma Agent MCP transport: ${server.type}`)
        }
        const url = new URL(server.url)
        assertLocalOrHttpsMcpEndpoint(url)
        await client.connect(
          new StreamableHTTPClientTransport(url, {
            requestInit: {
              headers: Object.fromEntries(server.headers.map(({ name, value }) => [name, value])),
              redirect: 'error'
            }
          }),
          { signal: input.signal }
        )
      } else {
        if (!server.command) throw new Error('Soma Agent stdio MCP server has no command.')
        await client.connect(
          new StdioClientTransport({
            command: server.command,
            args: [...server.args],
            env: Object.fromEntries(server.env.map(({ name, value }) => [name, value]))
          }),
          { signal: input.signal }
        )
      }
      const validator = new AjvJsonSchemaValidator()
      const outputValidators = new Map<string, (value: Json) => void>()
      const discovered = await loadMcpTools({
        signal: input.signal,
        client: {
          listTools: (cursor, signal) => client.listTools(cursor ? { cursor } : {}, { signal }),
          callTool: async (name, args, context) => {
            const receiptQuery = {
              invocationId: context.invocationId,
              name,
              arguments: args
            }
            if (input.receipts) await input.receipts.begin(receiptScope, receiptQuery)
            const result = await client.callTool({ name, arguments: args }, undefined, {
              signal: context.signal,
              resetTimeoutOnProgress: true,
              onprogress: (progress) => {
                if (progress.message) {
                  context.update([{ type: 'text', text: progress.message }])
                }
              }
            })
            if (input.receipts) {
              await input.receipts.complete(
                receiptScope,
                receiptQuery,
                CallToolResultSchema.parse(result)
              )
            }
            return result
          }
        },
        bind(definition) {
          const parameters = structuredClone(definition.inputSchema) as Record<string, Json>
          const validate = validator.getValidator<Json>(parameters)
          const output =
            definition.outputSchema === undefined
              ? undefined
              : validator.getValidator<Json>(definition.outputSchema as Record<string, unknown>)
          if (output) {
            outputValidators.set(definition.name, (value) => {
              if (!output(value).valid) throw new Error('Invalid MCP tool output')
            })
          }
          return {
            parameters,
            validate(value) {
              const result = validate(value)
              if (!result.valid) throw new Error('Invalid MCP tool arguments')
              return result.data
            },
            ...(output
              ? {
                  validateOutput(value: Json): void {
                    if (!output(value).valid) throw new Error('Invalid MCP tool output')
                  }
                }
              : {}),
            async authorize(args, context) {
              const name = canonicalToolName(server.name, definition.name)
              const response = await requestPermission(
                {
                  sessionId: input.sessionId,
                  toolCall: {
                    toolCallId: context.invocationId,
                    title: name,
                    kind: 'other',
                    status: 'pending',
                    rawInput: args,
                    _meta: { toolName: name }
                  },
                  options: [
                    { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
                    { optionId: 'deny', name: 'Deny', kind: 'reject_once' }
                  ]
                },
                context.signal
              )
              return (
                response.outcome.outcome === 'selected' && response.outcome.optionId === 'allow'
              )
            }
          }
        }
      })
      for (const tool of discovered) {
        const name = canonicalToolName(server.name, tool.name)
        if (toolNames.has(name)) throw new Error('Ambiguous MCP tool identity')
        toolNames.set(name, `mcp__${server.name}__${tool.name}`)
        tools.push({ ...tool, name })
        if (input.receipts) {
          recoveries.set(name, async (pending, signal) => {
            signal.throwIfAborted()
            if (pending.definition?.version !== tool.version) return undefined
            const args = pending.call.arguments
            if (!args || typeof args !== 'object' || Array.isArray(args)) return undefined
            const receipt = await input.receipts!.read(receiptScope, {
              invocationId: pending.invocationId,
              name: tool.name,
              arguments: args
            })
            signal.throwIfAborted()
            if (receipt.status !== 'completed' || !receipt.result) return undefined
            tool.validate(pending.call.arguments)
            const validateOutput = outputValidators.get(tool.name)
            if (validateOutput && !receipt.result.isError) {
              if (receipt.result.structuredContent === undefined) {
                throw new Error('Missing MCP structured output')
              }
              validateOutput(receipt.result.structuredContent as Json)
            }
            return mcpToolResult(receipt.result)
          })
        }
      }
    }
    return {
      tools,
      toolNames,
      hasPendingPermission: () => pendingPermissions > 0,
      close,
      recoverTool,
      async reconcile(session) {
        for (const pending of (await session.inspect()).pending) {
          if (pending.status !== 'unknown') continue
          const receipt = await recoverTool(pending, input.signal)
          if (receipt) await session.reconcile(pending.invocationId, receipt)
        }
      }
    }
  } catch (error) {
    try {
      await close()
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Soma Agent MCP startup failed')
    }
    throw error
  }
}

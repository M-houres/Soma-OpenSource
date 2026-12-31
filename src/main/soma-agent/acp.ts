import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

import * as acp from '@agentclientprotocol/sdk'
import {
  createJournalAgentStore,
  createMemoryAgentStore,
  openAgentSession,
  type AgentEvent,
  type AgentSession,
  type ContentBlock,
  type ModelUsage,
  type RunStatus
} from '@aipoch/agent-harness'
import { z } from 'zod'

import { SOMA_AGENT_DEFAULT_MAX_STEPS } from './defaults'
import { createSomaAgentModel } from './model'
import { connectSomaAgentMcp, type SomaAgentMcpConnection } from './mcp'
import { createSomaAgentContextMeter, createSomaAgentToolResultClearing } from './context-meter'
import { SomaAgentToolReceipts } from './tool-receipts'
import { openSomaAgentContextOwnerIndex } from './context-owner-index'
import { ACP_STEERING_METHOD, STEERING_IDLE_BEHAVIOR } from '../acp/native-follow-up'
import type { ResolvedProvider } from '../settings/provider-env'
import { ACP_MODEL_CALL_USAGE_META_KEY, ACP_MODEL_TURN_COUNT_META_KEY } from '../../shared/acp'

export const SOMA_AGENT_AUTH_METHOD = 'soma-agent'
export const SOMA_AGENT_INSTRUCTIONS = 'soma-agent/instructions'
export const SOMA_AGENT_TOOL_LESS = 'soma-agent/tool-less'
export const SOMA_AGENT_OWNER = 'soma-agent/owner'
export const SOMA_AGENT_EPHEMERAL_SESSION = 'soma-agent/ephemeral-session'
export const SOMA_AGENT_CHECKPOINT_LOCK_META = 'soma-agent/checkpoint-lock-operation'
export const SOMA_AGENT_CHECKPOINT_LOCK_METHOD = '_soma-agent/checkpoint-lock'

const SOMA_AGENT_MAX_STEP_CONTINUATIONS = 1
const SOMA_AGENT_MAX_OUTPUT_RECOVERIES = 1
const SOMA_AGENT_MAX_EMPTY_COMPLETIONS = 1
const SOMA_AGENT_OUTPUT_RECOVERY_PROMPT =
  'The previous response hit the output-token limit before producing a user-visible answer or tool call. Do not continue hidden reasoning. Use the minimum reasoning needed and immediately call the next required tool or provide the final answer.'
const SOMA_AGENT_EMPTY_COMPLETION_RECOVERY_PROMPT =
  'The previous response ended without a user-visible answer or tool call. Continue the conversation and either provide the requested answer or call the next required tool.'

const somaAgentOwnerSchema = z
  .object({
    projectId: z.string().min(1).max(512),
    sessionId: z.string().min(1).max(512).optional()
  })
  .strict()

const checkpointLockOperationSchema = z.string().uuid()
const steeringParamsSchema = z.strictObject({
  sessionId: z.string().min(1),
  prompt: z.array(z.record(z.string(), z.unknown())).min(1),
  _meta: z.strictObject({
    steering: z.strictObject({ idleBehavior: z.literal(STEERING_IDLE_BEHAVIOR) })
  })
})
const checkpointLockSchema = z.discriminatedUnion('status', [
  z.strictObject({
    operationId: checkpointLockOperationSchema,
    timeoutMs: z.number().int().positive(),
    status: z.literal('waiting')
  }),
  z.strictObject({
    operationId: checkpointLockOperationSchema,
    timeoutMs: z.number().int().positive(),
    status: z.enum(['acquired', 'timed-out', 'failed']),
    durationMs: z.number().int().nonnegative()
  })
])

type SomaAgentOwner = z.infer<typeof somaAgentOwnerSchema>
type SomaAgentSessionBinding = Readonly<{
  cwd: string
  owner?: SomaAgentOwner & { sessionId: string }
}>

export const somaAgentAcpConfigSchema = z
  .object({
    protocol: z.enum(['chat-completions', 'responses', 'messages']),
    endpoint: z
      .string()
      .url()
      .refine((value) => {
        const url = new URL(value)
        return (
          url.protocol === 'http:' &&
          ['127.0.0.1', '[::1]'].includes(url.hostname) &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash &&
          ['/v1/chat/completions', '/v1/responses', '/v1/messages'].includes(url.pathname)
        )
      }),
    token: z
      .string()
      .min(1)
      .regex(/^[^\r\n]+$/),
    model: z.string().trim().min(1),
    inputCapabilities: z
      .object({
        images: z.boolean().optional(),
        files: z.boolean().optional(),
        audio: z.boolean().optional(),
        video: z.boolean().optional()
      })
      .strict()
      .optional(),
    instructions: z.string().optional(),
    maxSteps: z.number().int().positive().max(1_000).optional(),
    maxOutputTokens: z.number().int().positive().max(1_048_576).optional(),
    reasoningEffort: z
      .enum(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'default'])
      .optional(),
    parameters: z.record(z.string(), z.unknown()).optional(),
    contextWindow: z.number().int().min(4_096).optional()
  })
  .strict()
  .refine(
    (value) =>
      new URL(value.endpoint).pathname ===
      `/v1/${value.protocol === 'chat-completions' ? 'chat/completions' : value.protocol}`,
    { message: 'The model protocol and loopback endpoint path must match.' }
  )

export type SomaAgentAcpConfig = z.infer<typeof somaAgentAcpConfigSchema>

type Entry = {
  session: AgentSession
  mcp: SomaAgentMcpConnection
  controller: AbortController
  active: boolean
  cancelled: boolean
  output: OutputObservation
  usage: UsageObservation
}

type OutputObservation = {
  attemptVisibleText: boolean
  attemptToolActivity: boolean
  turnVisibleText: boolean
  turnToolActivity: boolean
  lastFinishReason: 'complete' | 'tools' | 'length' | null
  lastFinishHadVisibleText: boolean
}

type ModelUsageObservation = {
  inputTokens: number
  cachedReadTokens: number
  cachedWriteTokens: number
  outputTokens: number
}

type UsageObservation = {
  calls: ModelUsageObservation[]
  unavailable: boolean
}

const beginOutputAttempt = (output: OutputObservation): void => {
  output.attemptVisibleText = false
  output.attemptToolActivity = false
  output.lastFinishReason = null
  output.lastFinishHadVisibleText = false
}

const beginOutputTurn = (output: OutputObservation): void => {
  beginOutputAttempt(output)
  output.turnVisibleText = false
  output.turnToolActivity = false
}

const createOutputObservation = (): OutputObservation => ({
  attemptVisibleText: false,
  attemptToolActivity: false,
  turnVisibleText: false,
  turnToolActivity: false,
  lastFinishReason: null,
  lastFinishHadVisibleText: false
})

const createUsageObservation = (): UsageObservation => ({
  calls: [],
  unavailable: false
})

const resetUsageObservation = (usage: UsageObservation): void => {
  usage.calls.length = 0
  usage.unavailable = false
}

const toModelUsageObservation = (usage: ModelUsage): ModelUsageObservation | undefined => {
  const cachedReadTokens = usage.cacheReadTokens ?? 0
  const cachedWriteTokens = usage.cacheWriteTokens ?? 0
  const cachedTokens = cachedReadTokens + cachedWriteTokens
  const inputTokens = usage.inputTokens - cachedTokens
  if (
    !Number.isSafeInteger(inputTokens) ||
    !Number.isSafeInteger(cachedTokens) ||
    !Number.isSafeInteger(usage.outputTokens) ||
    inputTokens < 0 ||
    cachedReadTokens < 0 ||
    cachedWriteTokens < 0 ||
    usage.outputTokens < 0
  ) {
    return undefined
  }
  return {
    inputTokens,
    cachedReadTokens,
    cachedWriteTokens,
    outputTokens: usage.outputTokens
  }
}

const observeModelUsage = (
  observation: UsageObservation,
  usage: ModelUsage | undefined
): ModelUsageObservation | undefined => {
  if (!usage) {
    observation.unavailable = true
    return undefined
  }
  const normalized = toModelUsageObservation(usage)
  if (!normalized) {
    observation.unavailable = true
    return undefined
  }
  observation.calls.push(normalized)
  return normalized
}

const aggregatePromptUsage = (observation: UsageObservation): acp.Usage | undefined => {
  if (observation.unavailable || observation.calls.length === 0) return undefined
  const totals = observation.calls.reduce(
    (sum, call) => ({
      inputTokens: sum.inputTokens + call.inputTokens,
      cachedReadTokens: sum.cachedReadTokens + call.cachedReadTokens,
      cachedWriteTokens: sum.cachedWriteTokens + call.cachedWriteTokens,
      outputTokens: sum.outputTokens + call.outputTokens
    }),
    { inputTokens: 0, cachedReadTokens: 0, cachedWriteTokens: 0, outputTokens: 0 }
  )
  const totalTokens =
    totals.inputTokens + totals.cachedReadTokens + totals.cachedWriteTokens + totals.outputTokens
  if (
    !Number.isSafeInteger(totals.inputTokens) ||
    !Number.isSafeInteger(totals.cachedReadTokens) ||
    !Number.isSafeInteger(totals.cachedWriteTokens) ||
    !Number.isSafeInteger(totals.outputTokens) ||
    !Number.isSafeInteger(totalTokens)
  ) {
    return undefined
  }
  return {
    totalTokens,
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    cachedReadTokens: totals.cachedReadTokens,
    cachedWriteTokens: totals.cachedWriteTokens
  }
}

const instructionFromMeta = (meta: Record<string, unknown> | null | undefined): string => {
  const value = meta?.[SOMA_AGENT_INSTRUCTIONS]
  return typeof value === 'string' ? value : ''
}

const convertPrompt = (blocks: readonly acp.ContentBlock[]): ContentBlock[] => {
  const result: ContentBlock[] = []
  for (const block of blocks) {
    if (block.type === 'text') {
      result.push({ type: 'text', text: block.text })
      continue
    }
    if (block.type === 'image' || block.type === 'audio') {
      result.push({
        type: block.type,
        mimeType: block.mimeType,
        source: `data:${block.mimeType};base64,${block.data}`
      })
      continue
    }
    if (block.type === 'resource' && 'text' in block.resource) {
      result.push({ type: 'text', text: block.resource.text })
      continue
    }
    if (block.type === 'resource' && 'blob' in block.resource && block.resource.mimeType) {
      const mimeType = block.resource.mimeType
      result.push({
        type: mimeType.startsWith('video/')
          ? 'video'
          : mimeType.startsWith('audio/')
            ? 'audio'
            : mimeType.startsWith('image/')
              ? 'image'
              : 'file',
        mimeType,
        source: `data:${mimeType};base64,${block.resource.blob}`
      })
      continue
    }
    if (block.type === 'resource_link') {
      result.push({
        type: 'text',
        text: block.name ? `[@${block.name}](${block.uri})` : block.uri
      })
      continue
    }
    throw new Error('Unsupported Soma Agent prompt content.')
  }
  return result
}

const modelProvider = (config: SomaAgentAcpConfig): ResolvedProvider => ({
  type: 'custom' as const,
  baseUrl: config.endpoint,
  openaiBaseUrl: config.endpoint,
  responsesBaseUrl: config.endpoint,
  model: config.model,
  key: config.token,
  apiEndpoints:
    config.protocol === 'messages'
      ? (['anthropic'] as const)
      : config.protocol === 'responses'
        ? (['responses'] as const)
        : (['openai'] as const),
  supportsImageInput: config.inputCapabilities?.images === true
})

const invalidSessionParams = (message: string): acp.RequestError =>
  acp.RequestError.invalidParams(undefined, message)

export const createSomaAgentAcpApp = (
  directory: string,
  initialConfig?: SomaAgentAcpConfig
): Readonly<{
  app: acp.AgentApp
  dispose(): Promise<void>
}> => {
  if (!isAbsolute(directory)) throw new Error('Soma Agent storage must be absolute')
  let config = initialConfig
  let disposed = false
  const lifetime = new AbortController()
  const entries = new Map<string, Entry>()
  const pending = new Set<Promise<unknown>>()
  const checkpointLockTrace = new AsyncLocalStorage<{
    operationId: string
    context: acp.AgentContext
  }>()
  const store = createJournalAgentStore({
    directory: join(directory, 'checkpoints'),
    onLockWait: ({ sessionId, ...event }) => {
      void sessionId
      const trace = checkpointLockTrace.getStore()
      if (!trace) return undefined
      return trace.context.notify(
        SOMA_AGENT_CHECKPOINT_LOCK_METHOD,
        checkpointLockSchema.parse({ operationId: trace.operationId, ...event })
      )
    }
  })
  const receipts = new SomaAgentToolReceipts(join(directory, 'tool-receipts'))
  const track = <T>(work: Promise<T>): Promise<T> => {
    pending.add(work)
    void work.finally(() => pending.delete(work)).catch(() => undefined)
    return work
  }
  const notifyUpdate = (
    client: acp.AgentContext,
    sessionId: string,
    update: acp.SessionUpdate
  ): void => {
    void client
      .notify(acp.methods.client.session.update, { sessionId, update })
      .catch(() => undefined)
  }
  const eventHandler =
    (
      client: acp.AgentContext,
      sessionId: string,
      toolNames: ReadonlyMap<string, string>,
      contextWindow: number,
      announced: Set<string>,
      completed: Set<string>,
      output: OutputObservation,
      usageObservation: UsageObservation
    ) =>
    (event: AgentEvent): void => {
      if (event.type === 'compaction') {
        const started = event.status === 'started'
        const committed = event.status === 'finished' && event.outcome.status === 'committed'
        notifyUpdate(client, sessionId, {
          sessionUpdate: started ? 'tool_call' : 'tool_call_update',
          toolCallId: `context-compaction:${event.compactionId}`,
          title: started
            ? 'Compacting context'
            : committed
              ? 'Context compacted'
              : 'Context compaction failed',
          kind: 'other',
          status: started ? 'in_progress' : committed ? 'completed' : 'failed'
        })
        return
      }
      if (event.type === 'model') {
        // Compaction has its own auxiliary-usage ledger; never fold its summary request into the
        // user-visible turn usage or per-call attribution.
        if (event.purpose === 'compaction') return
        if (event.event.type === 'finish') {
          const observedUsage = observeModelUsage(usageObservation, event.event.usage)
          if (observedUsage) {
            notifyUpdate(client, sessionId, {
              sessionUpdate: 'usage_update',
              used:
                observedUsage.inputTokens +
                observedUsage.cachedReadTokens +
                observedUsage.cachedWriteTokens,
              size: contextWindow
            })
          }
        }
        if (event.event.type === 'text-delta' || event.event.type === 'reasoning-delta') {
          if (!event.event.text) return
          if (event.event.type === 'text-delta' && event.event.text.trim()) {
            output.attemptVisibleText = true
            output.turnVisibleText = true
          }
          notifyUpdate(client, sessionId, {
            sessionUpdate:
              event.event.type === 'text-delta' ? 'agent_message_chunk' : 'agent_thought_chunk',
            messageId: `${event.requestId}:${event.event.type}`,
            content: { type: 'text', text: event.event.text }
          })
        }
        if (event.event.type === 'finish') {
          const hadVisibleText =
            output.attemptVisibleText ||
            event.event.content.some(
              (block) => block.type === 'text' && block.text.trim().length > 0
            )
          const hadToolActivity = output.attemptToolActivity || (event.event.calls?.length ?? 0) > 0
          output.turnVisibleText ||= hadVisibleText
          output.turnToolActivity ||= hadToolActivity
          output.lastFinishReason = event.event.reason
          output.lastFinishHadVisibleText = hadVisibleText
          output.attemptVisibleText = false
          output.attemptToolActivity = false
        }
        return
      }
      if (event.type === 'tool-update') {
        output.attemptToolActivity = true
        output.turnToolActivity = true
        notifyUpdate(client, sessionId, {
          sessionUpdate: 'tool_call_update',
          toolCallId: event.invocationId,
          status: 'in_progress',
          content: event.content
            .filter((block) => block.type === 'text')
            .map((content) => ({ type: 'content', content }))
        })
        return
      }
      if (event.type === 'checkpoint') {
        if (
          event.checkpoint.pending.length > 0 ||
          event.checkpoint.messages.some((message) => message.role === 'tool')
        ) {
          output.attemptToolActivity = true
          output.turnToolActivity = true
        }
        for (const tool of event.checkpoint.pending) {
          if (tool.status === 'planned' && !announced.has(tool.invocationId)) {
            announced.add(tool.invocationId)
            notifyUpdate(client, sessionId, {
              sessionUpdate: 'tool_call',
              toolCallId: tool.invocationId,
              title: toolNames.get(tool.call.name) ?? tool.call.name,
              kind: 'other',
              status: 'pending',
              rawInput: tool.call.arguments
            })
          }
        }
        for (const message of event.checkpoint.messages) {
          if (
            message.role !== 'tool' ||
            !message.invocationId ||
            !announced.has(message.invocationId) ||
            completed.has(message.invocationId)
          )
            continue
          completed.add(message.invocationId)
          notifyUpdate(client, sessionId, {
            sessionUpdate: 'tool_call_update',
            toolCallId: message.invocationId,
            status: message.isError ? 'failed' : 'completed',
            content: message.content
              .filter((block) => block.type === 'text')
              .map((content) => ({ type: 'content', content }))
          })
        }
      }
    }
  const open = async (
    sessionId: string,
    params: acp.NewSessionRequest | acp.ResumeSessionRequest,
    context: acp.AgentContext,
    resume = false
  ): Promise<void> => {
    if (!config || disposed) throw new Error('Soma Agent is not authenticated')
    if (entries.has(sessionId)) throw new Error('Soma Agent session is already attached')
    if (!/^[a-f0-9-]{36}$/.test(sessionId) || !isAbsolute(params.cwd)) {
      throw invalidSessionParams('Invalid Soma Agent session identity')
    }
    const ephemeral = params._meta?.[SOMA_AGENT_EPHEMERAL_SESSION] === true
    const rawOwner = params._meta?.[SOMA_AGENT_OWNER]
    if (ephemeral && (resume || rawOwner !== undefined)) {
      throw invalidSessionParams('Ephemeral sessions cannot have a durable owner or be resumed')
    }
    const owner = rawOwner === undefined ? undefined : somaAgentOwnerSchema.parse(rawOwner)
    const binding: SomaAgentSessionBinding = {
      cwd: resolve(params.cwd),
      ...(owner ? { owner: { ...owner, sessionId: owner.sessionId ?? sessionId } } : {})
    }
    const bindingFile = join(directory, `${sessionId}.json`)

    if (!ephemeral) await mkdir(directory, { recursive: true, mode: 0o700 })
    if (resume) {
      let bindingText: string
      try {
        bindingText = await readFile(bindingFile, 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        if (await store.load(sessionId)) {
          throw invalidSessionParams('Session binding is missing for an existing checkpoint')
        }
        throw acp.RequestError.resourceNotFound(sessionId)
      }
      const previous = JSON.parse(bindingText) as {
        cwd?: unknown
        owner?: { projectId?: unknown; sessionId?: unknown }
      }
      if (previous.cwd !== binding.cwd || !(await store.load(sessionId))) {
        throw invalidSessionParams('Session resume identity mismatch')
      }
      const previousOwner =
        previous.owner &&
        typeof previous.owner.projectId === 'string' &&
        typeof previous.owner.sessionId === 'string'
          ? { projectId: previous.owner.projectId, sessionId: previous.owner.sessionId }
          : undefined
      if (
        previousOwner &&
        (!binding.owner ||
          previousOwner.projectId !== binding.owner.projectId ||
          previousOwner.sessionId !== binding.owner.sessionId)
      ) {
        throw invalidSessionParams('Session resume owner mismatch')
      }
      if (!previousOwner && binding.owner) {
        const temporary = `${bindingFile}.${randomUUID()}.tmp`
        await writeFile(temporary, JSON.stringify(binding), { flag: 'wx', mode: 0o600 })
        await rename(temporary, bindingFile)
      }
    } else if (!ephemeral) {
      await writeFile(bindingFile, JSON.stringify(binding), { flag: 'wx', mode: 0o600 })
    }

    const sessionStore = ephemeral ? createMemoryAgentStore() : store
    const ownerIndex = binding.owner
      ? await openSomaAgentContextOwnerIndex(directory, binding.owner, sessionStore)
      : undefined
    const toolLess = params._meta?.[SOMA_AGENT_TOOL_LESS] === true
    if (toolLess && (params.mcpServers?.length ?? 0) > 0) {
      throw invalidSessionParams('Tool-less sessions cannot attach MCP servers')
    }
    const controller = new AbortController()
    const signal = AbortSignal.any([lifetime.signal, controller.signal])
    const receiptScope = binding.owner
      ? JSON.stringify(['soma-agent-owner', binding.owner.projectId, binding.owner.sessionId])
      : sessionId
    let mcp: SomaAgentMcpConnection | undefined
    let session: AgentSession | undefined
    try {
      mcp = await connectSomaAgentMcp({
        servers: params.mcpServers ?? [],
        sessionId,
        context,
        signal,
        ...(ephemeral ? {} : { receipts }),
        receiptScope
      })
      const contextWindow = config.contextWindow ?? 128_000
      const announced = new Set<string>()
      const completed = new Set<string>()
      const output = createOutputObservation()
      const usageObservation = createUsageObservation()
      const handleEvent = eventHandler(
        context,
        sessionId,
        mcp.toolNames,
        contextWindow,
        announced,
        completed,
        output,
        usageObservation
      )
      const meter = createSomaAgentContextMeter()
      const answerLimit =
        config.maxOutputTokens ?? (config.protocol === 'messages' ? 16_384 : undefined)
      const outputReserve = Math.min(answerLimit ?? 4_096, Math.floor(contextWindow / 4))
      const inputBudget = Math.floor(contextWindow * 0.9) - outputReserve
      const summaryCeiling = Math.min(answerLimit ?? 16_384, 16_384, Math.floor(contextWindow / 4))
      const summaryTarget = Math.min(
        8_192,
        summaryCeiling,
        Math.max(2_048, Math.floor(contextWindow * 0.1) + outputReserve)
      )
      const clearing = createSomaAgentToolResultClearing(inputBudget, meter)
      const model = createSomaAgentModel(modelProvider(config), {
        protocol: config.protocol,
        endpoint: config.endpoint,
        apiKey: config.token,
        model: config.model,
        sessionId,
        ...(config.reasoningEffort ? { reasoningEffort: config.reasoningEffort } : {}),
        ...(config.parameters
          ? {
              parameters: config.parameters as Record<string, import('@aipoch/agent-harness').Json>
            }
          : {})
      })
      session = await openAgentSession({
        sessionId,
        model,
        store: sessionStore,
        ...(ownerIndex ? { loadDeferredTools: () => ownerIndex.deferredTools(sessionId) } : {}),
        recoverDeferredTool: mcp.recoverTool,
        tools: toolLess ? [] : mcp.tools,
        instructions: [config.instructions ?? '', instructionFromMeta(params._meta)]
          .filter(Boolean)
          .join('\n\n'),
        maxSteps: config.maxSteps ?? SOMA_AGENT_DEFAULT_MAX_STEPS,
        maxOutputTokens: answerLimit ?? outputReserve,
        useProviderOutputDefault: answerLimit === undefined,
        compaction: {
          inputBudget,
          keepRecentItems: 1,
          maxOutputTokens: summaryTarget,
          availableOutputTokens: (request) => Math.max(1, contextWindow - meter.measure(request)),
          retryMaxOutputTokens: summaryCeiling,
          measure: (request) => meter.measure(request),
          admit: (request) => {
            if (meter.measure(request) + request.maxOutputTokens > contextWindow) {
              throw new Error('Compaction summary exceeds the model context budget.')
            }
            meter.summarizing(request)
          }
        },
        transformContext: (messages, _signal, projection) =>
          clearing.project(messages, projection?.preview),
        ...(toolLess
          ? {}
          : {
              toolResults: {
                authorize: async (_args, toolContext) =>
                  !toolContext.signal.aborted && toolContext.sessionId === sessionId
              }
            }),
        admit: (request) => {
          if (
            meter.measure(request) + Math.min(outputReserve, request.maxOutputTokens) >
            contextWindow
          ) {
            throw new Error('Request exceeds the model context budget.')
          }
          meter.admitted(request)
        },
        onEvent: (event) => {
          if (event.type === 'model' && event.event.type === 'finish' && event.event.usage) {
            meter.reported(event.requestId, event.event.usage)
          }
          handleEvent(event)
        }
      })
      if (resume) {
        const checkpoint = await session.inspect()
        for (const pendingTool of checkpoint.pending) {
          announced.add(pendingTool.invocationId)
        }
        if (checkpoint.run?.status === 'running') {
          await session.recover(checkpoint.run.id)
        }
        await mcp.reconcile(session)
      }
      await ownerIndex?.register(sessionId)
      signal.throwIfAborted()
      entries.set(sessionId, {
        session,
        mcp,
        controller,
        active: false,
        cancelled: false,
        output,
        usage: usageObservation
      })
    } catch (error) {
      controller.abort()
      const results = await Promise.allSettled([session?.dispose(), mcp?.close()])
      const cleanupFailures = results.flatMap((result) =>
        result.status === 'rejected' ? [result.reason] : []
      )
      if (cleanupFailures.length) {
        throw new AggregateError([error, ...cleanupFailures], 'Soma Agent session startup failed')
      }
      throw error
    }
  }
  const close = async (sessionId: string): Promise<void> => {
    const entry = entries.get(sessionId)
    if (!entry) return
    entries.delete(sessionId)
    entry.controller.abort()
    const results = await Promise.allSettled([entry.session.dispose(), entry.mcp.close()])
    const failures = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason] : []
    )
    if (failures.length) {
      throw new AggregateError(failures, 'Soma Agent session cleanup failed')
    }
  }
  const app = acp
    .agent({ name: 'soma-agent' })
    .onRequest(acp.methods.agent.initialize, () => ({
      protocolVersion: acp.PROTOCOL_VERSION,
      agentInfo: { name: 'soma-agent', version: '0.1.0' },
      _meta: { steering: { supported: true } },
      authMethods: [{ id: SOMA_AGENT_AUTH_METHOD, name: 'Soma Agent' }],
      agentCapabilities: {
        loadSession: false,
        mcpCapabilities: { http: true, sse: false },
        promptCapabilities: { image: true, audio: false, embeddedContext: true },
        sessionCapabilities: { resume: {}, close: {} }
      }
    }))
    .onRequest(acp.methods.agent.authenticate, (context) => {
      if (config || context.params.methodId !== SOMA_AGENT_AUTH_METHOD) {
        throw new Error('Invalid authentication transition')
      }
      config = somaAgentAcpConfigSchema.parse(context.params._meta?.['soma-agent'])
      return {}
    })
    .onRequest(acp.methods.agent.session.new, (context) =>
      track(
        (async () => {
          const sessionId = randomUUID()
          await open(sessionId, context.params, context.client)
          return {
            sessionId,
            modes: {
              currentModeId: 'default',
              availableModes: [{ id: 'default', name: 'Default' }]
            }
          }
        })()
      )
    )
    .onRequest(acp.methods.agent.session.resume, (context) =>
      track(
        (async () => {
          const operation = checkpointLockOperationSchema.safeParse(
            context.params._meta?.[SOMA_AGENT_CHECKPOINT_LOCK_META]
          )
          await (operation.success
            ? checkpointLockTrace.run(
                { operationId: operation.data, context: context.client },
                () => open(context.params.sessionId, context.params, context.client, true)
              )
            : open(context.params.sessionId, context.params, context.client, true))
          return {
            modes: {
              currentModeId: 'default',
              availableModes: [{ id: 'default', name: 'Default' }]
            }
          }
        })()
      )
    )
    .onRequest(acp.methods.agent.session.setMode, (context) => {
      if (!entries.has(context.params.sessionId)) throw new Error('Unknown Soma Agent session')
      if (context.params.modeId !== 'default') {
        throw new Error('Soma Agent permissions are owned by the host.')
      }
      return {}
    })
    .onRequest(acp.methods.agent.session.setConfigOption, (context) => {
      if (!entries.has(context.params.sessionId)) throw new Error('Unknown Soma Agent session')
      return { configOptions: [] }
    })
    .onRequest(ACP_STEERING_METHOD, steeringParamsSchema, async (context) => {
      const entry = entries.get(context.params.sessionId)
      const isCurrent = (): boolean =>
        Boolean(
          entry?.active &&
          !entry.cancelled &&
          !entry.mcp.hasPendingPermission() &&
          !disposed &&
          !context.signal.aborted
        )
      if (entry && isCurrent()) {
        const prompt = convertPrompt(
          context.params.prompt as unknown as readonly acp.ContentBlock[]
        )
        if (prompt.length) {
          const delivery = await entry.session.steerCurrentRun(prompt, { isCurrent })
          if (delivery === 'delivered') return { outcome: 'injected' as const }
          if (delivery === 'unconfirmed') {
            return { outcome: 'deliveryUnconfirmed' as const }
          }
        }
      }
      return {
        outcome: 'promptRequired' as const,
        reason: entry?.mcp.hasPendingPermission() ? 'pendingPermission' : 'noRunningTurn'
      }
    })
    .onRequest(acp.methods.agent.session.prompt, (context) =>
      track(
        (async (): Promise<acp.PromptResponse> => {
          const entry = entries.get(context.params.sessionId)
          if (!entry || disposed) throw new Error('Unknown Soma Agent session')
          if (entry.active) throw new Error('Soma Agent session is already running')
          entry.active = true
          entry.cancelled = false
          const cancel = (): void => {
            entry.cancelled = true
            entry.session.cancel()
          }
          context.signal.addEventListener('abort', cancel, { once: true })
          try {
            await entry.mcp.reconcile(entry.session)
            const checkpoint = await entry.session.inspect()
            for (const pendingTool of checkpoint.pending) {
              if (pendingTool.status === 'unknown') {
                await entry.session.defer(pendingTool.invocationId)
              }
            }
            const prompt = convertPrompt(context.params.prompt)
            if (!prompt.some((block) => block.type === 'text' && block.text.trim())) {
              throw new Error('Soma Agent prompt is empty')
            }
            const runPrompt = async (blocks: ContentBlock[]): Promise<RunStatus> => {
              beginOutputAttempt(entry.output)
              return await entry.session.prompt(blocks)
            }
            const continueRun = async (): Promise<RunStatus> => {
              beginOutputAttempt(entry.output)
              return await entry.session.continue()
            }
            beginOutputTurn(entry.output)
            resetUsageObservation(entry.usage)
            let status = await runPrompt(prompt)
            let stepContinuations = 0
            let outputRecoveries = 0
            let emptyCompletionRecoveries = 0
            while (!entry.cancelled) {
              while (status === 'budget') {
                if (entry.output.lastFinishReason === 'length') {
                  if (
                    entry.output.lastFinishHadVisibleText ||
                    outputRecoveries >= SOMA_AGENT_MAX_OUTPUT_RECOVERIES
                  ) {
                    break
                  }
                  outputRecoveries += 1
                  status = await runPrompt([
                    { type: 'text', text: SOMA_AGENT_OUTPUT_RECOVERY_PROMPT }
                  ])
                  continue
                }
                if (stepContinuations < SOMA_AGENT_MAX_STEP_CONTINUATIONS) {
                  const before = await entry.session.inspect()
                  stepContinuations += 1
                  status = await continueRun()
                  const after = await entry.session.inspect()
                  if (after.requestCount > before.requestCount) continue
                }
                break
              }
              const emptyCompletion =
                status === 'complete' &&
                !entry.output.turnVisibleText &&
                !entry.output.turnToolActivity
              if (
                !emptyCompletion ||
                emptyCompletionRecoveries >= SOMA_AGENT_MAX_EMPTY_COMPLETIONS
              ) {
                break
              }
              emptyCompletionRecoveries += 1
              status = await runPrompt([
                { type: 'text', text: SOMA_AGENT_EMPTY_COMPLETION_RECOVERY_PROMPT }
              ])
            }
            const emptyCompletion =
              status === 'complete' &&
              !entry.output.turnVisibleText &&
              !entry.output.turnToolActivity
            const stopReason: acp.StopReason = entry.cancelled
              ? 'cancelled'
              : status === 'complete' && !emptyCompletion
                ? 'end_turn'
                : status === 'cancelled'
                  ? 'cancelled'
                  : status === 'budget'
                    ? entry.output.lastFinishReason === 'length'
                      ? 'max_tokens'
                      : 'max_turn_requests'
                    : status === 'failed' || status === 'blocked' || emptyCompletion
                      ? 'refusal'
                      : 'end_turn'
            const usage = aggregatePromptUsage(entry.usage)
            const modelCallUsage =
              usage && entry.usage.calls.length > 0
                ? entry.usage.calls.map((call) => ({
                    inputTokens: call.inputTokens,
                    cachedReadTokens: call.cachedReadTokens,
                    cachedWriteTokens: call.cachedWriteTokens,
                    outputTokens: call.outputTokens
                  }))
                : undefined
            return {
              stopReason,
              ...(usage ? { usage } : {}),
              ...(usage && modelCallUsage
                ? {
                    _meta: {
                      [ACP_MODEL_TURN_COUNT_META_KEY]: modelCallUsage.length,
                      [ACP_MODEL_CALL_USAGE_META_KEY]: modelCallUsage
                    }
                  }
                : {})
            }
          } finally {
            context.signal.removeEventListener('abort', cancel)
            entry.active = false
            entry.cancelled = false
          }
        })()
      )
    )
    .onNotification(acp.methods.agent.session.cancel, (context) => {
      const entry = entries.get(context.params.sessionId)
      if (!entry?.active) return
      entry.cancelled = true
      entry.session.cancel()
    })
    .onRequest(acp.methods.agent.session.close, (context) =>
      track(
        (async () => {
          await close(context.params.sessionId)
          return {}
        })()
      )
    )

  return {
    app,
    async dispose() {
      disposed = true
      lifetime.abort()
      const results = await Promise.allSettled([
        ...pending,
        ...[...entries.keys()].map((sessionId) => close(sessionId))
      ])
      const failures = results.flatMap((result) =>
        result.status === 'rejected' ? [result.reason] : []
      )
      if (failures.length) throw new AggregateError(failures, 'Soma Agent shutdown failed')
    }
  }
}

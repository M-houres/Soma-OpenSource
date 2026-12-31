import {
  openAgentSession,
  type AgentEvent,
  type AgentModel,
  type AgentSession,
  type AgentSessionOptions,
  type AgentStore,
  type AgentTool,
  type AutomaticCompactionOptions,
  type ContentBlock,
  type RunStatus,
  type ToolGuard
} from '@aipoch/agent-harness'

import type { ResolvedProvider } from '../settings/provider-env'
import { SOMA_AGENT_DEFAULT_MAX_STEPS } from './defaults'
import { createSomaAgentModel, type SomaAgentModelOptions } from './model'

export type SomaAgentPromptInput = Readonly<{
  text: string
  attachments?: readonly ContentBlock[]
}>

export type SomaAgentTurnOptions = Readonly<{
  sessionId: string
  prompt: SomaAgentPromptInput
  model: AgentModel
  store?: AgentStore
  instructions?: string
  tools?: readonly AgentTool[]
  guards?: readonly ToolGuard[]
  maxSteps?: number
  maxOutputTokens?: number
  timeoutMs?: number
  signal?: AbortSignal
  compaction?: AutomaticCompactionOptions
  onEvent?: (event: AgentEvent) => void
  onObserverError?: (error: unknown) => void
}>

const promptBlocks = (prompt: SomaAgentPromptInput): ContentBlock[] => [
  ...(prompt.text ? [{ type: 'text' as const, text: prompt.text }] : []),
  ...(prompt.attachments ?? [])
]

export const openSomaAgentSession = (options: AgentSessionOptions): Promise<AgentSession> =>
  openAgentSession(options)

// Runs one explicit turn and returns the live session only after the host confirms disposal.
export const runSomaAgentTurn = async (
  options: SomaAgentTurnOptions
): Promise<Readonly<{ status: RunStatus }>> => {
  const blocks = promptBlocks(options.prompt)
  if (blocks.length === 0) throw new Error('Soma Agent prompt is empty.')
  const session = await openSomaAgentSession({
    sessionId: options.sessionId,
    model: options.model,
    ...(options.store ? { store: options.store } : {}),
    ...(options.instructions ? { instructions: options.instructions } : {}),
    ...(options.tools ? { tools: options.tools } : {}),
    ...(options.guards ? { guards: options.guards } : {}),
    ...(options.compaction ? { compaction: options.compaction } : {}),
    maxSteps: options.maxSteps ?? SOMA_AGENT_DEFAULT_MAX_STEPS,
    maxOutputTokens: options.maxOutputTokens ?? 4_096,
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.onEvent ? { onEvent: options.onEvent } : {}),
    ...(options.onObserverError ? { onObserverError: options.onObserverError } : {})
  })
  try {
    const status = await session.prompt(blocks)
    return { status }
  } finally {
    await session.dispose()
  }
}

export type SomaAgentProviderTurnOptions = Omit<SomaAgentTurnOptions, 'model'> &
  Readonly<{
    provider: ResolvedProvider
    modelOptions?: SomaAgentModelOptions
    model?: AgentModel
  }>

export const runSomaAgentProviderTurn = async (
  options: SomaAgentProviderTurnOptions
): Promise<Readonly<{ status: RunStatus }>> => {
  const model = options.model ?? createSomaAgentModel(options.provider, options.modelOptions)
  return runSomaAgentTurn({ ...options, model })
}

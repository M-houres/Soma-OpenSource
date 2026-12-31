import { createHash } from 'node:crypto'

import type { AgentMessage, ModelRequest, ModelUsage } from '@aipoch/agent-harness'

// The provider's reported input tokens are the authority. Before the next request, reuse the
// reported count for an unchanged prefix and estimate only appended messages conservatively.
type Snapshot = { fixed: string; hashes: string[]; bytes: number[] }
type Anchor = Snapshot & { tokens: number }

const DEFAULT_BYTES_PER_TOKEN = 4
const MIN_BYTES_PER_TOKEN = 1
const MAX_BYTES_PER_TOKEN = 8
const DELTA_SAFETY = 0.8
const ENVELOPE_TOKENS = 64

const hash = (text: string): string => createHash('sha256').update(text).digest('base64')

const snapshot = (request: Pick<ModelRequest, 'instructions' | 'tools' | 'messages'>): Snapshot => {
  const texts = request.messages.map((message) => JSON.stringify(message))
  return {
    fixed: hash(JSON.stringify([request.instructions, request.tools])),
    hashes: texts.map(hash),
    bytes: texts.map((text) => Buffer.byteLength(text, 'utf8'))
  }
}

const fixedBytes = (request: Pick<ModelRequest, 'instructions' | 'tools'>): number =>
  Buffer.byteLength(JSON.stringify([request.instructions, request.tools]), 'utf8')

export type SomaAgentContextMeter = {
  measure(request: ModelRequest): number
  measureMessages(messages: AgentMessage[]): number | undefined
  admitted(request: ModelRequest): void
  summarizing(request: ModelRequest): void
  reported(requestId: string, usage: ModelUsage): void
  overflowed(contextWindow: number): void
  messageTokens(message: AgentMessage): number
}

export const createSomaAgentContextMeter = (): SomaAgentContextMeter => {
  let ratio = DEFAULT_BYTES_PER_TOKEN
  let anchor: Anchor | undefined
  let last: ModelRequest | undefined
  const pending = new Map<string, { snapshot: Snapshot; bytes: number }>()
  const total = (request: ModelRequest, current: Snapshot): number =>
    fixedBytes(request) + current.bytes.reduce((sum, bytes) => sum + bytes, 0)
  const measure = (request: ModelRequest): number => {
    const current = snapshot(request)
    if (
      anchor &&
      anchor.fixed === current.fixed &&
      anchor.hashes.length <= current.hashes.length &&
      anchor.hashes.every((value, index) => current.hashes[index] === value)
    ) {
      const appended = current.bytes
        .slice(anchor.hashes.length)
        .reduce((sum, bytes) => sum + bytes, 0)
      return anchor.tokens + Math.ceil(appended / (ratio * DELTA_SAFETY))
    }
    return Math.ceil(total(request, current) / ratio) + ENVELOPE_TOKENS
  }
  return {
    measure,
    measureMessages: (messages) => (last ? measure({ ...last, messages }) : undefined),
    admitted(request) {
      const current = snapshot(request)
      last = request
      pending.set(request.requestId, { snapshot: current, bytes: total(request, current) })
    },
    summarizing(request) {
      const current = snapshot(request)
      pending.set(request.requestId, { snapshot: current, bytes: total(request, current) })
    },
    reported(requestId, usage) {
      const entry = pending.get(requestId)
      pending.clear()
      if (!entry || !Number.isSafeInteger(usage.inputTokens) || usage.inputTokens < 1) return
      const observed = entry.bytes / usage.inputTokens
      if (observed < MIN_BYTES_PER_TOKEN || observed > MAX_BYTES_PER_TOKEN) return
      ratio = observed
      anchor = { ...entry.snapshot, tokens: usage.inputTokens }
    },
    overflowed(contextWindow) {
      const rejected = [...pending.values()].at(-1)
      pending.clear()
      anchor = undefined
      if (rejected) {
        ratio = Math.max(
          MIN_BYTES_PER_TOKEN,
          Math.min(ratio, rejected.bytes / (contextWindow + 1 - ENVELOPE_TOKENS))
        )
      }
    },
    messageTokens(message) {
      return Math.ceil(Buffer.byteLength(JSON.stringify(message), 'utf8') / ratio)
    }
  }
}

const SOFT = 0.5
const TARGET = 0.4
const KEEP_RECENT_RESULTS = 6
const MIN_CLEARED_TOKENS = 500

export type SomaAgentToolResultClearing = {
  project(messages: readonly AgentMessage[], preview?: boolean): AgentMessage[]
}

const cleared = (message: AgentMessage): AgentMessage => {
  const text = message.content.reduce(
    (sum, block) => sum + (block.type === 'text' ? block.text.length : 0),
    0
  )
  const original = { ...message }
  delete original.modelContent
  return {
    ...original,
    content: [
      {
        type: 'text',
        text: `[Earlier tool result cleared to save context (${text} characters). If it is needed again, call read_tool_result with invocationId=${JSON.stringify(message.invocationId)}; do not repeat the original tool.]`
      }
    ]
  }
}

export const createSomaAgentToolResultClearing = (
  inputBudget: number,
  meter: SomaAgentContextMeter
): SomaAgentToolResultClearing => {
  const ids = new Set<string>()
  return {
    project(messages, preview = false) {
      const view = messages.map((message) =>
        message.role === 'tool' && message.invocationId && ids.has(message.invocationId)
          ? cleared(message)
          : message
      )
      let tokens = meter.measureMessages(view)
      if (tokens === undefined || tokens <= inputBudget * SOFT) return view
      const results = view.flatMap((message, index) =>
        message.role === 'tool' && message.invocationId ? [index] : []
      )
      for (const index of results.slice(0, -KEEP_RECENT_RESULTS)) {
        if (tokens <= inputBudget * TARGET) break
        const message = view[index]
        if (ids.has(message.invocationId!)) continue
        if (message.content.some((block) => block.type !== 'text')) continue
        const replacement = cleared(message)
        const saved = meter.messageTokens(message) - meter.messageTokens(replacement)
        if (saved < MIN_CLEARED_TOKENS) continue
        if (!preview) ids.add(message.invocationId!)
        view[index] = replacement
        tokens -= saved
      }
      return view
    }
  }
}

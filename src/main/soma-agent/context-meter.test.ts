import { describe, expect, it } from 'vitest'
import type { AgentMessage, ModelRequest } from '@aipoch/agent-harness'

import { createSomaAgentContextMeter, createSomaAgentToolResultClearing } from './context-meter'

const request = (id: string, messages: AgentMessage[]): ModelRequest => ({
  requestId: id,
  instructions: 'x'.repeat(40_000),
  tools: [],
  messages,
  maxOutputTokens: 1024
})

const user = (id: string, text: string): AgentMessage => ({
  id,
  role: 'user',
  content: [{ type: 'text', text }]
})

const exchange = (index: number, size: number): AgentMessage[] => [
  {
    id: `a${index}`,
    role: 'assistant',
    content: [],
    calls: [{ id: `c${index}`, name: 'tool', arguments: {} }]
  },
  {
    id: `t${index}`,
    role: 'tool',
    invocationId: `a${index}/c${index}`,
    content: [{ type: 'text', text: 'r'.repeat(size) }]
  }
]

describe('Soma Agent context meter', () => {
  it('reuses a reported prefix and estimates appended messages conservatively', () => {
    const meter = createSomaAgentContextMeter()
    const first = request('r1', [user('u1', 'hello')])
    meter.admitted(first)
    meter.reported('r1', { inputTokens: 10_000, outputTokens: 10 })

    const appended = 'y'.repeat(8_000)
    const next = request('r2', [...first.messages, user('u2', appended)])
    const delta = meter.measure(next) - 10_000
    const deltaBytes = Buffer.byteLength(JSON.stringify(next.messages[1]))
    expect(delta).toBeGreaterThan(Math.ceil(deltaBytes / 4))
  })

  it('prices an overflow rejection above the context window', () => {
    const meter = createSomaAgentContextMeter()
    const rejected = request('r1', [user('u1', 'z'.repeat(80_000))])
    meter.admitted(rejected)
    meter.overflowed(16_000)
    expect(meter.measure(rejected)).toBeGreaterThan(16_000)
  })
})

describe('Soma Agent tool result clearing', () => {
  it('keeps recent results and clears older large results by reference', () => {
    const meter = createSomaAgentContextMeter()
    const messages = [
      user('u', 'go'),
      ...Array.from({ length: 10 }, (_, index) => exchange(index, 8_000)).flat()
    ]
    meter.admitted(request('r', messages))
    const clearing = createSomaAgentToolResultClearing(40_000, meter)

    expect(clearing.project(messages, true)[2].content).toEqual([
      { type: 'text', text: expect.stringContaining('read_tool_result') }
    ])
    const view = clearing.project(messages)
    const results = view.filter((message) => message.role === 'tool')
    const cleared = results.filter((message) =>
      JSON.stringify(message.content).includes('read_tool_result')
    )
    expect(cleared.length).toBeGreaterThan(0)
    expect(results.slice(-6).every((message) => !cleared.includes(message))).toBe(true)
    expect(JSON.stringify(cleared[0].content)).toContain('invocationId=\\"a0/c0\\"')
    expect(messages[2].content[0]).toEqual({ type: 'text', text: 'r'.repeat(8_000) })
  })
})

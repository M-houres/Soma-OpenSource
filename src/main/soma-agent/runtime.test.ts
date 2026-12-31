import { describe, expect, it } from 'vitest'

import type { AgentEvent, AgentModel, ModelEvent, ModelRequest } from '@aipoch/agent-harness'
import { runSomaAgentTurn } from './runtime'

const model = (): AgentModel => ({
  id: 'test-model',
  capabilities: { tools: true, images: false, files: false },
  async *stream(_request: ModelRequest): AsyncIterable<ModelEvent> {
    yield { type: 'text-delta', text: 'Soma ready' }
    yield {
      type: 'finish',
      reason: 'complete',
      content: [{ type: 'text', text: 'Soma ready' }],
      usage: { inputTokens: 4, outputTokens: 2 }
    }
  }
})

describe('Soma Agent harness runtime', () => {
  it('runs a bounded turn through the durable harness loop', async () => {
    const events: AgentEvent[] = []
    const result = await runSomaAgentTurn({
      sessionId: 'soma-agent-session',
      prompt: { text: 'Verify the research workflow.' },
      model: model(),
      instructions: 'Use Soma tools only.',
      maxSteps: 4,
      maxOutputTokens: 128,
      onEvent: (event) => events.push(event)
    })

    expect(result).toEqual({ status: 'complete' })
    expect(
      events.some(
        (event) =>
          event.type === 'model' &&
          event.event.type === 'text-delta' &&
          event.event.text === 'Soma ready'
      )
    ).toBe(true)
  })

  it('rejects empty prompts before opening a provider session', async () => {
    await expect(
      runSomaAgentTurn({
        sessionId: 'soma-agent-session',
        prompt: { text: '' },
        model: model()
      })
    ).rejects.toThrow('prompt is empty')
  })
})

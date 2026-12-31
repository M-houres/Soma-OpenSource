import type { PromptResponse } from '@agentclientprotocol/sdk'

import { describe, expect, it } from 'vitest'

import { ACP_MODEL_CALL_USAGE_META_KEY, ACP_MODEL_TURN_COUNT_META_KEY } from '../../shared/acp'
import { somaAgentTurnAdapter } from './soma-agent-turn-adapter'

describe('somaAgentTurnAdapter', () => {
  it('projects exact call coverage into turn usage and latest context occupancy', async () => {
    const probe = await somaAgentTurnAdapter.begin({
      providerSessionId: 'soma-session-1',
      cwd: '/workspace'
    })
    const response = {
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
          { inputTokens: 6, cachedReadTokens: 4, cachedWriteTokens: 0, outputTokens: 2 },
          { inputTokens: 12, cachedReadTokens: 8, cachedWriteTokens: 0, outputTokens: 3 }
        ]
      }
    } satisfies PromptResponse

    await expect(Promise.resolve(probe.finalize({ response }))).resolves.toEqual({
      turnUsage: {
        inputTokens: 18,
        cacheTokens: 12,
        cachedReadTokens: 12,
        cachedWriteTokens: 0,
        outputTokens: 5
      },
      modelTurnCount: 2,
      modelCalls: [
        {
          inputTokens: 6,
          cacheTokens: 4,
          cachedReadTokens: 4,
          cachedWriteTokens: 0,
          outputTokens: 2
        },
        {
          inputTokens: 12,
          cacheTokens: 8,
          cachedReadTokens: 8,
          cachedWriteTokens: 0,
          outputTokens: 3
        }
      ],
      contextUsedTokens: 20,
      lastModelStepUsage: {
        inputTokens: 12,
        cacheTokens: 8,
        cachedReadTokens: 8,
        cachedWriteTokens: 0,
        outputTokens: 3
      }
    })
  })

  it('keeps total usage while rejecting incomplete per-call metadata', async () => {
    const probe = await somaAgentTurnAdapter.begin({
      providerSessionId: 'soma-session-1',
      cwd: '/workspace'
    })
    const response = {
      stopReason: 'end_turn',
      usage: {
        totalTokens: 20,
        inputTokens: 12,
        outputTokens: 2,
        cachedReadTokens: 6,
        cachedWriteTokens: 0
      },
      _meta: {
        [ACP_MODEL_TURN_COUNT_META_KEY]: 2,
        [ACP_MODEL_CALL_USAGE_META_KEY]: [
          { inputTokens: 6, cachedReadTokens: 3, cachedWriteTokens: 0, outputTokens: 1 }
        ]
      }
    } satisfies PromptResponse

    await expect(Promise.resolve(probe.finalize({ response }))).resolves.toEqual({
      turnUsage: {
        inputTokens: 12,
        cacheTokens: 6,
        cachedReadTokens: 6,
        cachedWriteTokens: 0,
        outputTokens: 2
      },
      modelTurnCount: 2
    })
  })

  it('infers one exact call when no per-call metadata is present', async () => {
    const probe = await somaAgentTurnAdapter.begin({
      providerSessionId: 'soma-session-1',
      cwd: '/workspace'
    })
    const response = {
      stopReason: 'end_turn',
      usage: {
        totalTokens: 12,
        inputTokens: 8,
        outputTokens: 2,
        cachedReadTokens: 2,
        cachedWriteTokens: 0
      }
    } satisfies PromptResponse

    await expect(Promise.resolve(probe.finalize({ response }))).resolves.toEqual({
      turnUsage: {
        inputTokens: 8,
        cacheTokens: 2,
        cachedReadTokens: 2,
        cachedWriteTokens: 0,
        outputTokens: 2
      }
    })
  })
})

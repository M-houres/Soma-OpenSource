import type { PromptResponse } from '@agentclientprotocol/sdk'

import {
  ACP_MODEL_CALL_USAGE_META_KEY,
  ACP_MODEL_TURN_COUNT_META_KEY,
  toAcpTurnTokenUsage
} from '../../shared/acp'
import type { AcpModelStepTokenUsage, AcpTurnTokenUsage } from '../../shared/acp-usage-contract'
import type { AcpProviderModelCallUsage, AcpProviderTurnAdapter } from './provider-turn-adapter'

const positiveSafeInteger = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined

const withoutTurnCount = (usage: AcpTurnTokenUsage): AcpModelStepTokenUsage => {
  const { turnCount: _turnCount, ...step } = usage
  return step
}

const toModelCalls = (value: unknown): AcpProviderModelCallUsage[] | undefined => {
  if (!Array.isArray(value) || value.length === 0) return undefined
  const calls: AcpProviderModelCallUsage[] = []
  for (const candidate of value) {
    const usage = toAcpTurnTokenUsage(candidate)
    if (!usage) return undefined
    calls.push(withoutTurnCount(usage))
  }
  return calls
}

const callsCoverTurnUsage = (
  calls: readonly AcpProviderModelCallUsage[],
  turnUsage: AcpTurnTokenUsage
): boolean => {
  const totals = calls.reduce(
    (sum, call) => ({
      inputTokens: sum.inputTokens + call.inputTokens,
      cacheTokens: sum.cacheTokens + call.cacheTokens,
      outputTokens: sum.outputTokens + call.outputTokens
    }),
    { inputTokens: 0, cacheTokens: 0, outputTokens: 0 }
  )
  return (
    totals.inputTokens === turnUsage.inputTokens &&
    totals.cacheTokens === turnUsage.cacheTokens &&
    totals.outputTokens === turnUsage.outputTokens
  )
}

export const somaAgentTurnAdapter: AcpProviderTurnAdapter = {
  begin: () => {
    let closed = false
    return {
      finalize: ({ response }: { response: Readonly<PromptResponse> }) => {
        if (closed) return {}
        closed = true
        const turnUsage = toAcpTurnTokenUsage(response.usage)
        if (!turnUsage) return {}

        const modelTurnCount = positiveSafeInteger(response._meta?.[ACP_MODEL_TURN_COUNT_META_KEY])
        const parsedCalls = toModelCalls(response._meta?.[ACP_MODEL_CALL_USAGE_META_KEY])
        const modelCalls =
          modelTurnCount !== undefined &&
          parsedCalls &&
          parsedCalls.length === modelTurnCount &&
          callsCoverTurnUsage(parsedCalls, turnUsage)
            ? parsedCalls
            : modelTurnCount === 1
              ? [withoutTurnCount(turnUsage)]
              : undefined
        const lastModelStepUsage = modelCalls?.at(-1)
        const contextUsedTokens = lastModelStepUsage
          ? lastModelStepUsage.inputTokens + lastModelStepUsage.cacheTokens
          : undefined

        return {
          turnUsage: withoutTurnCount(turnUsage),
          ...(modelTurnCount !== undefined ? { modelTurnCount } : {}),
          ...(modelCalls ? { modelCalls } : {}),
          ...(lastModelStepUsage ? { lastModelStepUsage } : {}),
          ...(contextUsedTokens !== undefined && Number.isSafeInteger(contextUsedTokens)
            ? { contextUsedTokens }
            : {})
        }
      },
      cancel: () => {
        closed = true
      }
    }
  }
}

import { describe, expect, it } from 'vitest'

import {
  applySomaSpecialistPromptContract,
  somaSpecialistPromptContractChecks,
  SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER,
  stripSomaSpecialistPromptContract
} from './soma-specialist-prompt-contract.mjs'

describe('Soma Specialist prompt contract', () => {
  it('adds every shared operating section once', () => {
    const base = '工作流程：分析输入。\n\n边界：不编造数据。'
    const contracted = applySomaSpecialistPromptContract(base)

    expect(contracted.match(new RegExp(SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER, 'gu'))).toHaveLength(
      1
    )
    expect(somaSpecialistPromptContractChecks(contracted)).toEqual({
      taskConfirmation: true,
      evidenceGrading: true,
      toolFailure: true,
      outputStructure: true,
      stoppingConditions: true,
      neighboringSpecialistHandoff: true,
      selfReview: true
    })
    expect(stripSomaSpecialistPromptContract(contracted)).toBe(base)
    expect(applySomaSpecialistPromptContract(contracted)).toBe(contracted)
  })
})

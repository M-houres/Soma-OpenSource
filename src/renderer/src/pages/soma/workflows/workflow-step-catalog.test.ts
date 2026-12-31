import { describe, expect, it } from 'vitest'

import { createWorkflowStepCatalog, findWorkflowStepDomainGroup } from './workflow-step-catalog'

describe('workflow step catalog', () => {
  it('builds a deduplicated research-action catalog rather than exposing installed capabilities', () => {
    const groups = createWorkflowStepCatalog('zh-Hans')
    const steps = groups.flatMap((group) => group.steps)

    expect(groups.length).toBeGreaterThanOrEqual(10)
    expect(steps.length).toBeGreaterThan(100)
    expect(steps.length).toBeLessThan(400)
    expect(new Set(steps.map((step) => step.key)).size).toBe(steps.length)
    expect(steps.some((step) => step.category === 'input')).toBe(true)
    expect(steps.some((step) => step.category === 'analysis')).toBe(true)
    expect(steps.some((step) => step.category === 'validation')).toBe(true)
    expect(steps.some((step) => step.category === 'output')).toBe(true)
    expect(steps.every((step) => step.title.trim().length > 0)).toBe(true)
  })

  it('keeps the same professional domain available in English and Chinese', () => {
    const english = createWorkflowStepCatalog('en')
    const chinese = createWorkflowStepCatalog('zh-Hans')

    const englishSteps = english.reduce((total, group) => total + group.steps.length, 0)
    const chineseSteps = chinese.reduce((total, group) => total + group.steps.length, 0)
    expect(englishSteps).toBe(chineseSteps)
  })

  it('maps shorter workflow domains to the closest professional step group', () => {
    const groups = createWorkflowStepCatalog('zh-Hans')

    expect(findWorkflowStepDomainGroup('基因组学', groups)?.domain).toBe('基因组与变异')
    expect(findWorkflowStepDomainGroup('Transcriptomics', groups)?.domain).toBe('转录组与单细胞')
    expect(findWorkflowStepDomainGroup('不存在的研究领域', groups)).toBeUndefined()
  })
})

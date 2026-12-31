import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { APP_ICONS } from '@/components/app-icons/registry'

import {
  compareSomaSpecialists,
  somaSpecialistColorKey,
  somaSpecialistIconKey,
  somaSpecialistName,
  SOMA_SPECIALIST_PRESENTATIONS,
  somaSpecialistPriority,
  somaSpecialistSummary
} from './soma-specialist-presentation'

const publicDataSpecialistIds = [
  'public-clinical-survey-specialist',
  'cancer-registry-rwe-specialist',
  'icu-ehr-public-data-specialist',
  'public-transcriptomics-specialist',
  'single-cell-spatial-atlas-specialist',
  'cancer-multiomics-public-data-specialist',
  'human-genetics-mendelian-randomization-specialist',
  'drug-target-pharmacology-data-specialist',
  'evidence-synthesis-meta-analysis-specialist',
  'medical-imaging-radiomics-specialist',
  'computational-pathology-specialist',
  'protein-structure-function-specialist',
  'microbiome-public-sequencing-specialist',
  'epigenetics-gene-regulation-specialist',
  'global-burden-public-health-specialist',
  'clinical-data-interoperability-specialist',
  'target-trial-emulation-specialist',
  'clinical-trial-design-regulatory-specialist',
  'clinical-pharmacology-safety-specialist',
  'pharmacogenomics-precision-dosing-specialist',
  'evidence-grading-guideline-specialist',
  'clinical-prediction-model-specialist',
  'imaging-ai-validation-specialist',
  'multiomics-integration-specialist',
  'causal-inference-biostatistics-specialist',
  'scientific-writing-reporting-specialist',
  'research-data-governance-specialist'
] as const

describe('Soma Specialist presentation', () => {
  it('covers every seeded Specialist with a unique Chinese name and a usable summary', () => {
    const seed = JSON.parse(
      readFileSync(join(process.cwd(), 'resources', 'specialists', 'seed-catalog.json'), 'utf8')
    ) as { specialists: Array<{ id: string }> }
    const ids = seed.specialists.map((specialist) => specialist.id)
    const entries = ids.map((id) => SOMA_SPECIALIST_PRESENTATIONS[id]!)

    expect(Object.keys(SOMA_SPECIALIST_PRESENTATIONS)).toHaveLength(ids.length)
    expect(new Set(entries.map((entry) => entry.name)).size).toBe(ids.length)
    expect(new Set(entries.map((entry) => entry.summary)).size).toBe(ids.length)
    expect(entries.every((entry) => /[\u4e00-\u9fff]/u.test(entry.name))).toBe(true)
    expect(entries.every((entry) => entry.summary.length >= 20)).toBe(true)
  })

  it('gives every built-in public-data Specialist a unique Chinese name and summary', () => {
    const names = publicDataSpecialistIds.map((id) => somaSpecialistName(id, id))
    const summaries = publicDataSpecialistIds.map((id) => somaSpecialistSummary(id, ''))

    expect(new Set(names).size).toBe(publicDataSpecialistIds.length)
    expect(names.every((name) => /[\u4e00-\u9fff]/u.test(name))).toBe(true)
    expect(summaries.every((summary) => summary.length >= 20)).toBe(true)
  })

  it('uses a real icon and palette entry for every built-in public-data Specialist', () => {
    for (const id of publicDataSpecialistIds) {
      expect(APP_ICONS[somaSpecialistIconKey(id, undefined) ?? '']).toBeDefined()
      expect(somaSpecialistColorKey(id, undefined)).toMatch(
        /^(teal|purple|amber|green|blue|slate)$/u
      )
    }
  })

  it('puts Auto Research first, then the public-data Specialists in product order', () => {
    expect(somaSpecialistPriority('auto-research-specialist')).toBe(0)
    publicDataSpecialistIds.forEach((id, index) => {
      expect(somaSpecialistPriority(id)).toBe(index + 1)
    })

    const ordered = [
      { id: 'future-specialist', name: '未来专家' },
      ...publicDataSpecialistIds
        .map((id) => ({ id, name: somaSpecialistName(id, id) }))
        .toReversed(),
      { id: 'auto-research-specialist', name: '自动科研专家' }
    ].sort(compareSomaSpecialists)

    expect(ordered.map((item) => item.id)).toEqual([
      'auto-research-specialist',
      ...publicDataSpecialistIds,
      'future-specialist'
    ])
  })
})

import { describe, expect, it } from 'vitest'

import { canonicalSomaSkillPackageId, findSomaSkillPackage } from './soma-skill-packages'

describe('Soma skill package lookup', () => {
  it('resolves current ids and pre-1.5 aliases case-insensitively', () => {
    expect(findSomaSkillPackage('evidence-guidelines-public-health')?.id).toBe(
      'evidence-synthesis-literature'
    )
    expect(findSomaSkillPackage(' public-health-evidence ')?.id).toBe(
      'evidence-synthesis-literature'
    )
    expect(canonicalSomaSkillPackageId('GENOMIC-DATA-TOOLS')).toBe('genomics-evolution-engineering')
    expect(canonicalSomaSkillPackageId('precision-medicine')).toBe('variant-clinical-genomics')
    expect(canonicalSomaSkillPackageId('academic-writing-output')).toBe(
      'academic-writing-dissemination'
    )
    expect(canonicalSomaSkillPackageId('lab-automation-experimental')).toBe(
      'experimental-methods-lab-automation'
    )
    expect(canonicalSomaSkillPackageId('clinical-data-rwe')).toBe('real-world-evidence-causal')
    expect(canonicalSomaSkillPackageId('clinical-statistics')).toBe(
      'clinical-statistics-prediction'
    )
    expect(findSomaSkillPackage('research-foundation')?.number).toBe('00')
  })

  it('does not invent a package for unknown or empty ids', () => {
    expect(findSomaSkillPackage('not-a-package')).toBeUndefined()
    expect(findSomaSkillPackage('')).toBeUndefined()
    expect(findSomaSkillPackage(undefined)).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'

import { formatScientificNotation } from './scientific-notation'

describe('formatScientificNotation', () => {
  it('formats common isotope labels in resource names', () => {
    expect(formatScientificNotation('13C 代谢通量')).toBe('¹³C 代谢通量')
    expect(formatScientificNotation('13C-MFA')).toBe('¹³C-MFA')
    expect(formatScientificNotation('31P-NMR and 15N tracing')).toBe('³¹P-NMR and ¹⁵N tracing')
    expect(formatScientificNotation('18F-FDG and 68Ga-PSMA PET')).toBe('¹⁸F-FDG and ⁶⁸Ga-PSMA PET')
    expect(formatScientificNotation('99mTc-SPECT and 177Lu-DOTATATE')).toBe(
      '⁹⁹ᵐTc-SPECT and ¹⁷⁷Lu-DOTATATE'
    )
  })

  it('does not rewrite identifiers, ordinary numbers, or unknown labels', () => {
    expect(formatScientificNotation('13c-metabolic-flux')).toBe('13c-metabolic-flux')
    expect(formatScientificNotation('C13')).toBe('C13')
    expect(formatScientificNotation('13Cohort')).toBe('13Cohort')
    expect(formatScientificNotation('2026 Q2 release')).toBe('2026 Q2 release')
  })

  it('folds superscripts through NFKC search normalization', () => {
    expect(formatScientificNotation('13C-MFA').normalize('NFKC').toLowerCase()).toBe('13c-mfa')
  })
})

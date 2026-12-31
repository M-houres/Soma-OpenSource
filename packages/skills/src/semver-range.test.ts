import { describe, expect, it } from 'vitest'

import { isValidSemverRange, satisfiesSemverRange } from './semver-range'

describe('Skill versionRange semantics', () => {
  it.each([
    ['4.6.12', '>=4.6.0 <5.0.0', true],
    ['4.6.12', '^4.6.0', true],
    ['5.0.0', '^4.6.0', false],
    ['4.6.12', '~4.6.0', true],
    ['4.7.0', '~4.6.0', false],
    ['0.2.5', '^0.2.0', true],
    ['0.3.0', '^0.2.0', false],
    ['0.0.3', '^0.0.3', true],
    ['0.0.4', '^0.0.3', false],
    ['4.6.12', '4.x', true],
    ['5.0.0', '4.x', false],
    ['4.6.12', '4.6.x', true],
    ['4.7.0', '4.6.x', false],
    ['4.6.12', '>=4.6.0 <4.7.0 || >=5.0.0', true],
    ['5.1.0', '>=4.6.0 <4.7.0 || >=5.0.0', true],
    ['4.7.0', '>=4.6.0 <4.7.0 || >=5.0.0', false],
    ['4.6.12', '4.6.0 - 4.6.12', true],
    ['4.6.13', '4.6.0 - 4.6.12', false],
    ['4.6.12', '*', true]
  ])('evaluates %s against %s', (version, range, expected) => {
    expect(satisfiesSemverRange(version, range)).toBe(expected)
  })

  it.each(['', '>=', '^1.2', '1.2.3 ||', '1.2.3 - 2.0', '>=1.2.3 <x'])(
    'rejects invalid range %s',
    (range) => {
      expect(isValidSemverRange(range)).toBe(false)
      expect(satisfiesSemverRange('4.6.12', range)).toBe(false)
    }
  )
})

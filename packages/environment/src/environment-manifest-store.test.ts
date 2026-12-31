import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  environmentManifestDirectory,
  environmentManifestPath,
  isEnvironmentManifestChecksum
} from './environment-manifest-store'

const checksum = 'a'.repeat(64)

describe('environment manifest store paths', () => {
  it('accepts a lowercase SHA-256 digest', () => {
    expect(isEnvironmentManifestChecksum(checksum)).toBe(true)
    expect(environmentManifestPath('/data', checksum)).toBe(
      join(environmentManifestDirectory('/data'), `${checksum}.json`)
    )
  })

  it.each([
    '../escape',
    '..\\escape',
    `${'a'.repeat(63)}`,
    `${'A'.repeat(64)}`,
    `${'a'.repeat(64)}.json`,
    '',
    'a/b'
  ])('rejects a value that is not a bare digest: %s', (value) => {
    expect(isEnvironmentManifestChecksum(value)).toBe(false)
    expect(() => environmentManifestPath('/data', value)).toThrow(
      'Environment manifest checksum must be a lowercase SHA-256 digest.'
    )
  })

  it('never resolves outside the manifest directory', () => {
    const directory = environmentManifestDirectory('/data')
    const path = environmentManifestPath('/data', checksum)
    expect(relative(directory, path)).toBe(`${checksum}.json`)
  })
})

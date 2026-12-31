import { describe, expect, it } from 'vitest'

import { compareVersionManifests } from './verify-version-json-consistency.mjs'

const manifest = (overrides = {}) => ({
  version: '1.0.1',
  releaseDate: '2026-10-30T00:00:00.000Z',
  notes: 'notes',
  localizedNotes: { 'zh-Hans': '说明' },
  downloads: {
    'win-x64': {
      url: 'https://soma.restin.top/app/stable/releases/1.0.1/Soma-1.0.1-win-x64-setup.exe',
      size: 1,
      sha256: 'a'.repeat(64)
    }
  },
  ...overrides
})

describe('version.json consistency', () => {
  it('ignores releaseDate while requiring the same downloads and notes', () => {
    expect(
      compareVersionManifests(manifest(), manifest({ releaseDate: '2026-10-30T01:00:00.000Z' }))
    ).toEqual([])
  })

  it('rejects a different download set', () => {
    const published = manifest()
    published.downloads['win-x64'].sha256 = 'b'.repeat(64)
    expect(compareVersionManifests(manifest(), published)).toContain(
      'downloads differs between the generated and release-published manifest'
    )
  })

  it('rejects a different version or missing downloads', () => {
    expect(compareVersionManifests(manifest(), manifest({ version: '1.0.2' }))).toContain(
      'version differs: generated=1.0.1 published=1.0.2'
    )
    expect(compareVersionManifests(manifest(), manifest({ downloads: undefined }))).toContain(
      'downloads must be an object'
    )
  })
})

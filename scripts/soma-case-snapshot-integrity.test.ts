import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  CASE_SNAPSHOT_CANONICALIZATION,
  normalizeCaseContentVerification,
  verifyCaseSnapshotBytes
} from './lib/soma-case-snapshot-integrity.mjs'

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

const source = {
  protocolSection: {
    identificationModule: { nctId: 'NCT04788511' },
    statusModule: { overallStatus: 'COMPLETED' }
  },
  resultsSection: {
    outcomeMeasuresModule: {
      outcomeMeasures: [
        {
          title: 'KCCQ-CSS',
          denoms: [{ counts: [{ groupId: 'A', value: '258' }] }],
          classes: [
            {
              categories: [
                { measurements: [{ groupId: 'A', value: '16.6', spread: '15.3' }] }
              ]
            }
          ]
        }
      ]
    }
  },
  versionHolder: '2026-10-24'
}

const canonicalString = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalString).join(',')}]`
  if (!value || typeof value !== 'object') return JSON.stringify(value)
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalString(value[key as keyof typeof value])}`)
    .join(',')}}`
}

const withoutVersionHolder = () => {
  const copy = structuredClone(source) as Record<string, unknown>
  delete copy.versionHolder
  return copy
}

const expectedCanonicalSha256 = sha256(canonicalString(withoutVersionHolder()))
const rawSource = Buffer.from(JSON.stringify(source), 'utf8')
const pinnedSha256 = sha256(rawSource.toString('utf8'))
const contentVerification = {
  algorithm: 'sha256' as const,
  canonicalization: CASE_SNAPSHOT_CANONICALIZATION,
  canonicalSha256: expectedCanonicalSha256,
  volatileJsonPointers: ['/versionHolder']
}

describe('case snapshot integrity', () => {
  it('accepts the exact pinned raw snapshot', () => {
    expect(
      verifyCaseSnapshotBytes(rawSource, {
        sizeBytes: rawSource.byteLength,
        sha256: pinnedSha256,
        contentVerification
      })
    ).toEqual({ mode: 'pinned', rawSha256: pinnedSha256, sizeBytes: rawSource.byteLength })
  })

  it('accepts a registry timestamp-only change and records the observed value', () => {
    const refreshed = Buffer.from(
      JSON.stringify({ ...source, versionHolder: '2026-10-26' }, null, 2),
      'utf8'
    )
    const result = verifyCaseSnapshotBytes(refreshed, {
      sha256: pinnedSha256,
      contentVerification
    })
    expect(result).toMatchObject({
      mode: 'canonical-content',
      canonicalSha256: expectedCanonicalSha256,
      volatileValues: [{ pointer: '/versionHolder', value: '2026-10-26' }]
    })
  })

  it('accepts equivalent JSON formatting and object key order', () => {
    const reordered = Buffer.from(
      JSON.stringify({
        versionHolder: '2026-10-27',
        resultsSection: source.resultsSection,
        protocolSection: source.protocolSection
      }),
      'utf8'
    )
    expect(
      verifyCaseSnapshotBytes(reordered, { sha256: pinnedSha256, contentVerification }).mode
    ).toBe('canonical-content')
  })

  it.each([
    ['study status', (copy: typeof source) => (copy.protocolSection.statusModule.overallStatus = 'TERMINATED')],
    [
      'sample size',
      (copy: typeof source) =>
        (copy.resultsSection.outcomeMeasuresModule.outcomeMeasures[0].denoms[0].counts[0].value =
          '257')
    ],
    [
      'effect estimate',
      (copy: typeof source) =>
        (copy.resultsSection.outcomeMeasuresModule.outcomeMeasures[0].classes[0].categories[0].measurements[0].value =
          '16.5')
    ]
  ])('rejects any scientific content change: %s', (_label, mutate) => {
    const changed = structuredClone(source)
    mutate(changed)
    expect(() =>
      verifyCaseSnapshotBytes(Buffer.from(JSON.stringify(changed), 'utf8'), {
        sha256: pinnedSha256,
        contentVerification
      })
    ).toThrow(/content fingerprint mismatch/iu)
  })

  it('rejects an unsupported canonicalization declaration', () => {
    expect(() =>
      normalizeCaseContentVerification({ ...contentVerification, canonicalization: 'unknown' })
    ).toThrow(/unsupported JSON canonicalization/iu)
  })
})

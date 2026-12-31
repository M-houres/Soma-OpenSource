import { describe, expect, it } from 'vitest'
import { buildArtifactLiteratureIntegrityBlock } from './export-integrity'
import type { ArtifactLiteratureIntegrity } from '../../shared/artifact-literature'

const integrity = (
  gate: ArtifactLiteratureIntegrity['gate'],
  references: ArtifactLiteratureIntegrity['references']
): ArtifactLiteratureIntegrity => ({ schemaVersion: 1, gate, references })

const notice = (type: string, source: 'crossref' | 'publisher' = 'crossref') => ({
  doi: '10.1000/retracted',
  type,
  source
})

describe('Artifact literature integrity export gate', () => {
  it('blocks only confirmed retractions and withdrawals while preserving notice detail', () => {
    const block = buildArtifactLiteratureIntegrityBlock([
      {
        fileId: 'artifact-1',
        versionId: 'version-1',
        suggestedName: 'report.pdf',
        integrity: integrity('blocked', [
          {
            itemId: 'retracted',
            title: 'Retracted paper',
            doi: '10.1000/retracted',
            status: 'retracted',
            checkedAt: 10,
            notices: [notice('withdrawal'), notice('retraction')]
          },
          {
            itemId: 'corrected',
            title: 'Corrected paper',
            doi: '10.1000/corrected',
            status: 'review',
            notices: [notice('correction')]
          }
        ])
      }
    ])
    expect(block).toMatchObject({
      key: expect.stringMatching(/^[a-f0-9]{64}$/u),
      references: [
        {
          fileId: 'artifact-1',
          versionId: 'version-1',
          suggestedName: 'report.pdf',
          itemId: 'retracted',
          notices: [
            { type: 'retraction', source: 'crossref' },
            { type: 'withdrawal', source: 'crossref' }
          ]
        }
      ]
    })
  })

  it('keeps the acknowledgement key stable across input and notice ordering', () => {
    const entry = (id: string, notices: string[]) => ({
      fileId: `artifact-${id}`,
      versionId: `version-${id}`,
      suggestedName: `${id}.txt`,
      integrity: integrity('blocked', [
        {
          itemId: `item-${id}`,
          title: `Title ${id}`,
          doi: `10.1000/${id}`,
          status: 'retracted' as const,
          checkedAt: 10,
          notices: notices.map((type) => notice(type))
        }
      ])
    })
    const first = buildArtifactLiteratureIntegrityBlock([
      entry('b', ['retraction', 'withdrawal']),
      entry('a', ['retraction'])
    ])
    const second = buildArtifactLiteratureIntegrityBlock([
      entry('a', ['retraction']),
      entry('b', ['withdrawal', 'retraction'])
    ])
    expect(first?.key).toBe(second?.key)
    expect(first?.references.map(({ fileId }) => fileId)).toEqual(['artifact-a', 'artifact-b'])
  })

  it('changes the key when a saved publication check changes', () => {
    const entry = (checkedAt: number) => ({
      fileId: 'artifact-1',
      versionId: 'version-1',
      suggestedName: 'report.pdf',
      integrity: integrity('blocked', [
        {
          itemId: 'retracted',
          title: 'Retracted paper',
          status: 'retracted' as const,
          checkedAt,
          notices: [notice('retraction')]
        }
      ])
    })
    expect(buildArtifactLiteratureIntegrityBlock([entry(10)])?.key).not.toBe(
      buildArtifactLiteratureIntegrityBlock([entry(11)])?.key
    )
  })

  it('does not block clear, review, unchecked, or invalid-only evidence', () => {
    expect(
      buildArtifactLiteratureIntegrityBlock([
        {
          fileId: 'artifact-1',
          versionId: 'version-1',
          suggestedName: 'report.pdf',
          integrity: integrity('review', [
            {
              itemId: 'unchecked',
              title: 'Unchecked',
              status: 'unchecked',
              notices: []
            }
          ])
        }
      ])
    ).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import { artifactLiteratureManifestSchema } from '../../shared/artifact-literature'
import { projectArtifactLiteratureIntegrity } from './literature-integrity'

const reference = (id: string, doi: string) => ({
  itemId: id,
  metadataRevision: 1,
  item: {
    itemType: 'journalArticle' as const,
    title: `Paper ${id}`,
    abstract: '',
    issuedText: '',
    containerTitle: '',
    shortTitle: '',
    language: '',
    rights: '',
    url: '',
    extra: '',
    typeFields: {},
    creators: [],
    identifiers: [{ scheme: 'doi' as const, value: doi, isPrimary: true }]
  }
})

const manifest = () =>
  artifactLiteratureManifestSchema.parse({
    schemaVersion: 1,
    styleId: 'apa',
    locale: 'en-US',
    references: [reference('a', '10.1234/a'), reference('b', '10.1234/b')],
    citations: [
      { citationId: 'one', itemId: 'a', metadataRevision: 1 },
      { citationId: 'two', itemId: 'b', metadataRevision: 1 }
    ]
  })

const checkpoint = (doi: string, notices: unknown[] = []) =>
  JSON.stringify({ doi, checkedAt: 123, notices })

describe('Artifact literature publication integrity', () => {
  it('passes only when every cited reference has a matching clean saved check', () => {
    const integrity = projectArtifactLiteratureIntegrity(manifest(), [
      {
        itemId: 'a',
        provider: 'crossref-publication-check',
        externalId: '10.1234/a',
        rawMetadataJson: checkpoint('10.1234/a')
      },
      {
        itemId: 'b',
        provider: 'crossref-publication-check',
        externalId: '10.1234/b',
        rawMetadataJson: checkpoint('10.1234/b')
      }
    ])
    expect(integrity.gate).toBe('pass')
    expect(integrity.references.every(({ status }) => status === 'clear')).toBe(true)
  })

  it('blocks sharing review when a cited paper has a retraction or withdrawal notice', () => {
    const integrity = projectArtifactLiteratureIntegrity(manifest(), [
      {
        itemId: 'a',
        provider: 'crossref-publication-check',
        externalId: '10.1234/a',
        rawMetadataJson: checkpoint('10.1234/a', [
          { doi: '10.1234/retraction', type: 'retraction', source: 'retraction-watch' }
        ])
      },
      {
        itemId: 'b',
        provider: 'crossref-publication-check',
        externalId: '10.1234/b',
        rawMetadataJson: checkpoint('10.1234/b')
      }
    ])
    expect(integrity.gate).toBe('blocked')
    expect(integrity.references.find(({ itemId }) => itemId === 'a')).toMatchObject({
      status: 'retracted',
      notices: [expect.objectContaining({ type: 'retraction' })]
    })
  })

  it('keeps missing, corrupt, and mismatched checks visible as not clear', () => {
    const missing = projectArtifactLiteratureIntegrity(manifest(), [])
    expect(missing.gate).toBe('review')
    expect(missing.references.map(({ status }) => status)).toEqual(['unchecked', 'unchecked'])

    const corrupt = projectArtifactLiteratureIntegrity(manifest(), [
      {
        itemId: 'a',
        provider: 'crossref-publication-check',
        externalId: '10.1234/a',
        rawMetadataJson: '{'
      },
      {
        itemId: 'b',
        provider: 'crossref-publication-check',
        externalId: '10.1234/b',
        rawMetadataJson: checkpoint('10.1234/wrong')
      }
    ])
    expect(corrupt.gate).toBe('review')
    expect(corrupt.references.map(({ status }) => status)).toEqual(['invalid', 'invalid'])
  })
})

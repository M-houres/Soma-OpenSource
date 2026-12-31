import type { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  artifactLiteratureManifestSchema,
  type ArtifactLiteratureManifest
} from '../../shared/artifact-literature'
import { canonicalJson, sha256 } from '../artifacts/provenance-canonical'
import { createProvenanceTestFixture } from '../artifacts/provenance-test-fixtures'
import {
  capturePackageArtifactLiterature,
  mapPackageArtifactLiterature,
  validatePackageArtifactLiterature
} from './artifact-literature'
import { packageArtifactLiteratureSchema } from './artifact-literature-contract'
import { prepareNativePublication } from './native-snapshot'
import { COLUMNS, type PackageRecords } from './records-contract'

const emptyRecords = (artifactVersionIds: string[] = ['version-1']): PackageRecords => ({
  schemaVersion: 1,
  tables: Object.fromEntries(
    Object.keys(COLUMNS).map((table) => [
      table,
      table === 'ArtifactVersion' ? artifactVersionIds.map((id) => ({ id })) : []
    ])
  ) as unknown as PackageRecords['tables']
})

const fullRow = (
  table: keyof typeof COLUMNS,
  overrides: Record<string, string | number | boolean | null>
): Record<string, string | number | boolean | null> =>
  Object.fromEntries(
    COLUMNS[table]
      .split(' ')
      .map((column) => [column, Object.hasOwn(overrides, column) ? overrides[column]! : null])
  )

const reference = {
  itemId: 'lit-1',
  metadataRevision: 1,
  item: {
    itemType: 'journalArticle' as const,
    title: 'Retracted Paper',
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
    identifiers: [{ scheme: 'doi' as const, value: '10.1234/retracted', isPrimary: true }]
  }
}

const baseManifest = (): ArtifactLiteratureManifest =>
  artifactLiteratureManifestSchema.parse({
    schemaVersion: 1,
    styleId: 'apa',
    locale: 'en-US',
    references: [reference],
    citations: [{ citationId: 'c1', itemId: 'lit-1', metadataRevision: 1 }]
  })

const retractedSnapshot = {
  doi: '10.1234/retracted',
  checkedAt: 123,
  notices: [
    {
      doi: '10.1234/retraction',
      type: 'retraction',
      source: 'retraction-watch' as const
    }
  ]
}

const storedRow = (manifest = baseManifest(), versionId = 'version-1') => {
  const manifestJson = canonicalJson(JSON.parse(JSON.stringify(manifest)))
  return {
    artifactVersionId: versionId,
    schemaVersion: 1 as const,
    styleId: manifest.styleId,
    locale: manifest.locale,
    manifestJson,
    checksum: sha256(manifestJson),
    createdAt: '2026-12-16T12:00:00.000Z'
  }
}

let fixture: Awaited<ReturnType<typeof createProvenanceTestFixture>> | undefined
afterEach(async () => {
  await fixture?.dispose()
  fixture = undefined
})

describe('Session package Artifact Literature evidence', () => {
  it('embeds current retraction checks into packaged manifests', async () => {
    const records = emptyRecords()
    const client = {
      artifactLiteratureManifest: {
        findMany: vi.fn().mockResolvedValue([storedRow()])
      },
      literatureSourceRecord: {
        findMany: vi.fn().mockResolvedValue([
          {
            itemId: 'lit-1',
            externalId: '10.1234/retracted',
            rawMetadataJson: JSON.stringify(retractedSnapshot)
          }
        ])
      }
    } as unknown as PrismaClient
    await capturePackageArtifactLiterature(client, records)
    validatePackageArtifactLiterature(records)
    const manifest = artifactLiteratureManifestSchema.parse(
      JSON.parse(records.artifactLiterature!.manifests[0]!.manifestJson)
    )
    expect(manifest.publicationChecks).toEqual([{ itemId: 'lit-1', snapshot: retractedSnapshot }])
    expect(records.artifactLiterature!.manifests[0]!.checksum).toBe(
      sha256(records.artifactLiterature!.manifests[0]!.manifestJson)
    )
  })

  it('remaps artifact and literature identities while preserving sealed checks', () => {
    const manifest = artifactLiteratureManifestSchema.parse({
      ...baseManifest(),
      publicationChecks: [{ itemId: 'lit-1', snapshot: retractedSnapshot }]
    })
    const section = packageArtifactLiteratureSchema.parse({
      schemaVersion: 1,
      manifests: [storedRow(manifest)]
    })
    const mapped = mapPackageArtifactLiterature(section, {
      'version-1': 'local-version-1',
      'lit-1': 'local-lit-1'
    })
    const records = emptyRecords(['local-version-1'])
    records.artifactLiterature = mapped
    validatePackageArtifactLiterature(records)
    const row = mapped.manifests[0]!
    const mappedManifest = artifactLiteratureManifestSchema.parse(JSON.parse(row.manifestJson))
    expect(row.artifactVersionId).toBe('local-version-1')
    expect(mappedManifest.references[0]!.itemId).toBe('local-lit-1')
    expect(mappedManifest.citations[0]!.itemId).toBe('local-lit-1')
    expect(mappedManifest.publicationChecks?.[0]!.itemId).toBe('local-lit-1')
    expect(row.checksum).toBe(sha256(row.manifestJson))
  })

  it('rejects a publication check whose DOI no longer matches the cited reference', () => {
    const manifest = artifactLiteratureManifestSchema.parse({
      ...baseManifest(),
      publicationChecks: [
        {
          itemId: 'lit-1',
          snapshot: { ...retractedSnapshot, doi: '10.1234/other' }
        }
      ]
    })
    const json = canonicalJson(JSON.parse(JSON.stringify(manifest)))
    const records = emptyRecords()
    records.artifactLiterature = {
      schemaVersion: 1,
      manifests: [
        {
          ...storedRow(manifest),
          manifestJson: json,
          checksum: sha256(json)
        }
      ]
    }
    expect(() => validatePackageArtifactLiterature(records)).toThrow('DOI mismatch')
  })

  it('projects retractions from packaged snapshots after import without live library rows', async () => {
    fixture = await createProvenanceTestFixture()
    const { client } = fixture
    await client.fileOriginSession.create({
      data: { projectId: 'project-1', sessionId: 'session-1', titleSnapshot: 'Imported' }
    })
    await client.artifactLineage.create({
      data: {
        id: 'artifact-1',
        projectId: 'project-1',
        sessionId: 'session-1',
        normalizedFilename: 'paper.pdf',
        filename: 'paper.pdf'
      }
    })
    await client.artifactVersion.create({
      data: {
        id: 'version-1',
        artifactId: 'artifact-1',
        versionNumber: 1,
        filename: 'paper.pdf',
        state: 'finalized',
        managedVisibleAt: new Date(),
        contentStorageKey: 'artifacts/project-1/session-1/paper.pdf',
        sizeBytes: 1n,
        checksum: 'a'.repeat(64),
        evidenceJson: '{}',
        evidenceChecksum: 'b'.repeat(64),
        evidenceStorageKey: 'artifacts/project-1/session-1/paper-evidence.json',
        evidenceSchemaVersion: 1,
        artifactRunId: 'run-1',
        rootFrameId: 'frame-1',
        agentFrameId: 'frame-1',
        messageBranchId: 'branch-1',
        runtimeSegmentId: 'runtime-1',
        promptMessageId: 'prompt-1'
      }
    })
    const manifest = artifactLiteratureManifestSchema.parse({
      ...baseManifest(),
      publicationChecks: [{ itemId: 'lit-1', snapshot: retractedSnapshot }]
    })
    const manifestJson = canonicalJson(JSON.parse(JSON.stringify(manifest)))
    await client.artifactLiteratureManifest.create({
      data: {
        artifactVersionId: 'version-1',
        schemaVersion: 1,
        styleId: manifest.styleId,
        locale: manifest.locale,
        manifestJson,
        checksum: sha256(manifestJson)
      }
    })
    const result = await fixture.repository.getVersionLiteratureIntegrity({
      projectId: 'project-1',
      artifactId: 'artifact-1',
      versionId: 'version-1'
    })
    expect(result.integrity?.gate).toBe('blocked')
    expect(result.integrity?.references[0]).toMatchObject({
      itemId: 'lit-1',
      status: 'retracted'
    })
  })

  it('publishes packaged manifests into the native provenance tables', async () => {
    fixture = await createProvenanceTestFixture()
    const { client } = fixture
    const timestamp = '2026-12-16T12:00:00.000Z'
    const records = emptyRecords()
    records.tables.FileOriginSession = [
      fullRow('FileOriginSession', {
        projectId: 'project-1',
        sessionId: 'session-1',
        titleSnapshot: 'Imported',
        state: 'active',
        createdAt: timestamp,
        updatedAt: timestamp
      })
    ]
    records.tables.ArtifactLineage = [
      fullRow('ArtifactLineage', {
        id: 'artifact-1',
        projectId: 'project-1',
        sessionId: 'session-1',
        normalizedFilename: 'paper.pdf',
        filename: 'paper.pdf',
        currentVersionId: 'version-1',
        createdAt: timestamp,
        updatedAt: timestamp
      })
    ]
    records.tables.ArtifactVersion = [
      fullRow('ArtifactVersion', {
        id: 'version-1',
        artifactId: 'artifact-1',
        versionNumber: 1,
        filename: 'paper.pdf',
        originKind: 'agent_generated',
        state: 'finalized',
        managedVisibleAt: timestamp,
        contentStorageKey: 'artifacts/project-1/session-1/paper.pdf',
        sizeBytes: '1',
        checksum: 'a'.repeat(64),
        evidenceJson: '{}',
        evidenceChecksum: 'b'.repeat(64),
        evidenceStorageKey: 'artifacts/project-1/session-1/paper-evidence.json',
        evidenceSchemaVersion: 1,
        artifactRunId: 'run-1',
        rootFrameId: 'frame-1',
        agentFrameId: 'frame-1',
        messageBranchId: 'branch-1',
        runtimeSegmentId: 'runtime-1',
        promptMessageId: 'prompt-1',
        createdAt: timestamp,
        updatedAt: timestamp
      })
    ]
    const manifest = artifactLiteratureManifestSchema.parse({
      ...baseManifest(),
      publicationChecks: [{ itemId: 'lit-1', snapshot: retractedSnapshot }]
    })
    records.artifactLiterature = packageArtifactLiteratureSchema.parse({
      schemaVersion: 1,
      manifests: [storedRow(manifest)]
    })
    const publish = prepareNativePublication(records)
    await client.$transaction((transaction) => publish(transaction))
    const stored = await client.artifactLiteratureManifest.findUnique({
      where: { artifactVersionId: 'version-1' }
    })
    expect(stored?.checksum).toBe(sha256(stored!.manifestJson))
    const integrity = await fixture.repository.getVersionLiteratureIntegrity({
      projectId: 'project-1',
      artifactId: 'artifact-1',
      versionId: 'version-1'
    })
    expect(integrity.integrity?.gate).toBe('blocked')
  })
})

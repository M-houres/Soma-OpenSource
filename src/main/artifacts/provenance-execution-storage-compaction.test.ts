import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createProjectDbClient, migrateApplicationDatabase } from '../projects/prisma-client'
import {
  compactLegacyArtifactExecutionSnapshots,
  reclaimArtifactDatabaseFreePages
} from './provenance-execution-storage-compaction'
import {
  decodeArtifactExecutionSnapshotFromStorage,
  encodeArtifactExecutionSnapshotForStorage
} from './provenance-execution-storage'

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex')

let storageRoot: string | undefined
let disconnect: (() => Promise<void>) | undefined

afterEach(async () => {
  await disconnect?.()
  disconnect = undefined
  if (storageRoot) {
    await rm(storageRoot, { recursive: true, force: true })
    storageRoot = undefined
  }
})

describe('Artifact execution snapshot storage compaction', () => {
  it('compacts only verified compressible legacy snapshots', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-snapshot-compaction-'))
    const client = createProjectDbClient(storageRoot)
    disconnect = () => client.$disconnect()
    await migrateApplicationDatabase(client)

    await client.fileOriginSession.create({
      data: { projectId: 'project-1', sessionId: 'session-1' }
    })
    await client.artifactLineage.create({
      data: {
        id: 'artifact-1',
        projectId: 'project-1',
        sessionId: 'session-1',
        filename: 'result.json',
        normalizedFilename: 'result.json'
      }
    })

    const compressible = JSON.stringify({
      schemaVersion: 2,
      payload: 'repeated execution output '.repeat(20_000)
    })
    const invalid = JSON.stringify({ schemaVersion: 2, owner: 'different' })
    const incompressible = '{"schemaVersion":2,"payload":"xyz"}'
    const alreadyEncodedSource = JSON.stringify({
      schemaVersion: 2,
      payload: 'already compacted '.repeat(2_000)
    })
    const alreadyEncoded = encodeArtifactExecutionSnapshotForStorage(alreadyEncodedSource)
    expect(alreadyEncoded).not.toBe(alreadyEncodedSource)

    await client.artifactVersion.createMany({
      data: [
        {
          id: 'version-compressible',
          artifactId: 'artifact-1',
          versionNumber: 1,
          filename: 'result.json',
          originKind: 'legacy',
          state: 'finalized',
          contentStorageKey: 'artifacts/project-1/session-1/result-1.json',
          sizeBytes: 1n,
          checksum: 'a'.repeat(64),
          executionSnapshotJson: compressible,
          executionSnapshotChecksum: sha256(compressible),
          executionSnapshotStorageKey: 'execution-1.json',
          executionSnapshotSchemaVersion: 2
        },
        {
          id: 'version-invalid',
          artifactId: 'artifact-1',
          versionNumber: 2,
          filename: 'result.json',
          originKind: 'legacy',
          state: 'finalized',
          contentStorageKey: 'artifacts/project-1/session-1/result-2.json',
          sizeBytes: 1n,
          checksum: 'b'.repeat(64),
          executionSnapshotJson: invalid,
          executionSnapshotChecksum: sha256(`${invalid}-other`),
          executionSnapshotStorageKey: 'execution-2.json',
          executionSnapshotSchemaVersion: 2
        },
        {
          id: 'version-incompressible',
          artifactId: 'artifact-1',
          versionNumber: 3,
          filename: 'result.json',
          originKind: 'legacy',
          state: 'finalized',
          contentStorageKey: 'artifacts/project-1/session-1/result-3.json',
          sizeBytes: 1n,
          checksum: 'c'.repeat(64),
          executionSnapshotJson: incompressible,
          executionSnapshotChecksum: sha256(incompressible),
          executionSnapshotStorageKey: 'execution-3.json',
          executionSnapshotSchemaVersion: 2
        },
        {
          id: 'version-already-encoded',
          artifactId: 'artifact-1',
          versionNumber: 4,
          filename: 'result.json',
          originKind: 'legacy',
          state: 'finalized',
          contentStorageKey: 'artifacts/project-1/session-1/result-4.json',
          sizeBytes: 1n,
          checksum: 'd'.repeat(64),
          executionSnapshotJson: alreadyEncoded,
          executionSnapshotChecksum: sha256(alreadyEncodedSource),
          executionSnapshotStorageKey: 'execution-4.json',
          executionSnapshotSchemaVersion: 2
        }
      ]
    })

    const first = await compactLegacyArtifactExecutionSnapshots(client, {
      batchSize: 2,
      batchDelayMs: 0
    })
    expect(first).toMatchObject({
      scannedRows: 3,
      compactedRows: 1,
      skippedInvalidRows: 1,
      skippedIncompressibleRows: 1,
      skippedRacedRows: 0
    })
    expect(first.savedBytes).toBeGreaterThan(100_000)

    const rows = await client.artifactVersion.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, executionSnapshotJson: true, executionSnapshotChecksum: true }
    })
    const byId = new Map(rows.map((row) => [row.id, row]))
    const compacted = byId.get('version-compressible')!
    expect(JSON.parse(compacted.executionSnapshotJson!)).toMatchObject({
      $somaExecutionSnapshotEncoding: 'gzip-base64-v1'
    })
    expect(decodeArtifactExecutionSnapshotFromStorage(compacted.executionSnapshotJson!)).toBe(
      compressible
    )
    expect(compacted.executionSnapshotChecksum).toBe(sha256(compressible))
    expect(byId.get('version-invalid')?.executionSnapshotJson).toBe(invalid)
    expect(byId.get('version-incompressible')?.executionSnapshotJson).toBe(incompressible)
    expect(byId.get('version-already-encoded')?.executionSnapshotJson).toBe(alreadyEncoded)

    await expect(
      compactLegacyArtifactExecutionSnapshots(client, { batchSize: 2, batchDelayMs: 0 })
    ).resolves.toEqual({
      scannedRows: 2,
      compactedRows: 0,
      skippedInvalidRows: 1,
      skippedIncompressibleRows: 1,
      skippedRacedRows: 0,
      savedBytes: 0
    })
  })

  it('reclaims dominant free pages only when the live database and volume have room', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-database-reclaim-'))
    const client = createProjectDbClient(storageRoot)
    disconnect = () => client.$disconnect()
    await migrateApplicationDatabase(client)

    await client.$executeRawUnsafe('CREATE TABLE "ReclaimProbe" ("payload" TEXT NOT NULL)')
    await client.$executeRawUnsafe(
      'INSERT INTO "ReclaimProbe" ("payload") VALUES (?)',
      'reclaimable database pages '.repeat(20_000)
    )
    await client.$executeRawUnsafe('DROP TABLE "ReclaimProbe"')

    const skipped = await reclaimArtifactDatabaseFreePages(client, {
      minFreeBytes: 64 * 1024,
      minFreeRatio: 0.1,
      maxLiveBytes: 32 * 1024 * 1024,
      reserveBytes: 0,
      readAvailableBytes: async () => 1
    })
    expect(skipped).toMatchObject({
      status: 'skipped',
      reason: 'insufficient-free-space',
      reclaimedBytes: 0
    })
    expect(skipped.freeBytesBefore).toBeGreaterThan(64 * 1024)

    const reclaimed = await reclaimArtifactDatabaseFreePages(client, {
      minFreeBytes: 64 * 1024,
      minFreeRatio: 0.1,
      maxLiveBytes: 32 * 1024 * 1024,
      reserveBytes: 0,
      readAvailableBytes: async () => 1024 * 1024 * 1024
    })
    expect(reclaimed).toMatchObject({ status: 'reclaimed' })
    expect(reclaimed.reclaimedBytes).toBeGreaterThan(64 * 1024)
    expect(reclaimed.databaseBytesAfter).toBeLessThan(reclaimed.databaseBytesBefore)
    expect(reclaimed.freeBytesAfter).toBeLessThan(reclaimed.freeBytesBefore)
  })
})

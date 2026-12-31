import { createHash } from 'node:crypto'
import { statfs } from 'node:fs/promises'
import { dirname } from 'node:path'

import type { PrismaClient } from '@prisma/client'

import {
  ARTIFACT_EXECUTION_SNAPSHOT_STORAGE_ENVELOPE_PREFIX,
  decodeArtifactExecutionSnapshotFromStorage,
  encodeArtifactExecutionSnapshotForStorageAsync
} from './provenance-execution-storage'

const DEFAULT_BATCH_SIZE = 8
const DEFAULT_BATCH_DELAY_MS = 50
const DEFAULT_STARTUP_DELAY_MS = 30_000
const MAX_BATCH_SIZE = 64
const MAX_BATCH_DELAY_MS = 2_000
const MAX_STARTUP_DELAY_MS = 60_000
const MIN_RECLAIM_FREE_BYTES = 32 * 1024 * 1024
const MIN_RECLAIM_FREE_RATIO = 0.25
const MAX_RECLAIM_LIVE_BYTES = 256 * 1024 * 1024
const RECLAIM_FREE_SPACE_RESERVE_BYTES = 64 * 1024 * 1024

type ArtifactExecutionSnapshotCompactionReport = {
  scannedRows: number
  compactedRows: number
  skippedInvalidRows: number
  skippedIncompressibleRows: number
  skippedRacedRows: number
  savedBytes: number
}

type ArtifactExecutionSnapshotCompactionOptions = {
  batchSize?: number
  batchDelayMs?: number
}

type ArtifactDatabasePageReclamationOptions = {
  minFreeBytes?: number
  minFreeRatio?: number
  maxLiveBytes?: number
  reserveBytes?: number
  readAvailableBytes?: (directory: string) => Promise<number>
}

type ArtifactDatabasePageReclamationReport = {
  status: 'reclaimed' | 'skipped' | 'failed'
  reason?:
    | 'free-space-below-threshold'
    | 'live-data-too-large'
    | 'database-path-unavailable'
    | 'free-space-unavailable'
    | 'insufficient-free-space'
  databaseBytesBefore: number
  databaseBytesAfter: number
  freeBytesBefore: number
  freeBytesAfter: number
  reclaimedBytes: number
  durationMs: number
  error?: unknown
}

type ArtifactExecutionSnapshotCompactionStarterOptions = {
  getClient: () => Promise<PrismaClient>
  startupDelayMs?: number
  compaction?: ArtifactExecutionSnapshotCompactionOptions
  reclamation?: ArtifactDatabasePageReclamationOptions
  onReport?: (report: ArtifactExecutionSnapshotCompactionReport) => void
  onReclamation?: (report: ArtifactDatabasePageReclamationReport) => void
  onError?: (error: unknown) => void
}

const boundedInteger = (value: number | undefined, fallback: number, maximum: number): number => {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(maximum, Math.max(1, Math.floor(value)))
}

const boundedDelay = (value: number | undefined, fallback: number, maximum: number): number => {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(maximum, Math.max(0, Math.floor(value)))
}

const delay = (milliseconds: number): Promise<void> =>
  milliseconds <= 0
    ? Promise.resolve()
    : new Promise((resolve) => {
        const timer = setTimeout(resolve, milliseconds)
        timer.unref?.()
      })

const isPlainExecutionSnapshotObject = (value: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(value)
    return Boolean(parsed) && typeof parsed === 'object' && !Array.isArray(parsed)
  } catch {
    return false
  }
}

const executionSnapshotChecksum = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

type DatabasePageStats = {
  pageSize: number
  pageCount: number
  freePages: number
  databasePath: string
}

const readDatabasePageStats = async (client: PrismaClient): Promise<DatabasePageStats> => {
  const [pages] = await client.$queryRawUnsafe<
    Array<{ pageSize: bigint | number; pageCount: bigint | number; freePages: bigint | number }>
  >(
    `SELECT (SELECT "page_size" FROM pragma_page_size) AS "pageSize", (SELECT "page_count" FROM pragma_page_count) AS "pageCount", (SELECT "freelist_count" FROM pragma_freelist_count) AS "freePages"`
  )
  const databaseList =
    await client.$queryRawUnsafe<Array<{ name: string; file: string }>>('PRAGMA database_list')
  return {
    pageSize: Number(pages?.pageSize ?? 0),
    pageCount: Number(pages?.pageCount ?? 0),
    freePages: Number(pages?.freePages ?? 0),
    databasePath: databaseList.find((entry) => entry.name === 'main')?.file ?? ''
  }
}

const readAvailableVolumeBytes = async (directory: string): Promise<number> => {
  const stats = await statfs(directory)
  return Number(stats.bavail) * Number(stats.bsize)
}

/**
 * Re-encodes legacy plaintext Artifact execution snapshots in small CAS-protected batches.
 * The checksum continues to describe the decoded canonical JSON, so readers and mirrors see the
 * same bytes. Invalid or racing rows are never overwritten.
 */
const compactLegacyArtifactExecutionSnapshots = async (
  client: PrismaClient,
  options: ArtifactExecutionSnapshotCompactionOptions = {}
): Promise<ArtifactExecutionSnapshotCompactionReport> => {
  const batchSize = boundedInteger(options.batchSize, DEFAULT_BATCH_SIZE, MAX_BATCH_SIZE)
  const batchDelayMs = boundedDelay(
    options.batchDelayMs,
    DEFAULT_BATCH_DELAY_MS,
    MAX_BATCH_DELAY_MS
  )
  const report: ArtifactExecutionSnapshotCompactionReport = {
    scannedRows: 0,
    compactedRows: 0,
    skippedInvalidRows: 0,
    skippedIncompressibleRows: 0,
    skippedRacedRows: 0,
    savedBytes: 0
  }
  let cursor: string | undefined

  for (;;) {
    const rows = await client.artifactVersion.findMany({
      where: {
        AND: [
          { executionSnapshotJson: { not: null } },
          {
            executionSnapshotJson: {
              not: { startsWith: ARTIFACT_EXECUTION_SNAPSHOT_STORAGE_ENVELOPE_PREFIX }
            }
          },
          { executionSnapshotChecksum: { not: null } },
          ...(cursor ? [{ id: { gt: cursor } }] : [])
        ]
      },
      orderBy: { id: 'asc' },
      take: batchSize,
      select: {
        id: true,
        executionSnapshotJson: true,
        executionSnapshotChecksum: true
      }
    })
    if (rows.length === 0) break

    for (const row of rows) {
      report.scannedRows += 1
      const raw = row.executionSnapshotJson
      const checksum = row.executionSnapshotChecksum
      if (!raw || !checksum) {
        report.skippedInvalidRows += 1
        continue
      }
      let decoded: string
      try {
        decoded = decodeArtifactExecutionSnapshotFromStorage(raw)
      } catch {
        report.skippedInvalidRows += 1
        continue
      }
      if (
        decoded !== raw ||
        !isPlainExecutionSnapshotObject(raw) ||
        executionSnapshotChecksum(raw) !== checksum
      ) {
        report.skippedInvalidRows += 1
        continue
      }
      const encoded = await encodeArtifactExecutionSnapshotForStorageAsync(raw)
      if (encoded === raw) {
        report.skippedIncompressibleRows += 1
        continue
      }
      const update = await client.artifactVersion.updateMany({
        where: { id: row.id, executionSnapshotChecksum: checksum },
        data: { executionSnapshotJson: encoded }
      })
      if (update.count !== 1) {
        report.skippedRacedRows += 1
        continue
      }
      report.compactedRows += 1
      report.savedBytes += Buffer.byteLength(raw, 'utf8') - Buffer.byteLength(encoded, 'utf8')
    }

    cursor = rows.at(-1)!.id
    if (rows.length === batchSize) await delay(batchDelayMs)
  }

  return report
}

const skippedPageReclamation = (
  stats: DatabasePageStats,
  reason: ArtifactDatabasePageReclamationReport['reason'],
  startedAt: number
): ArtifactDatabasePageReclamationReport => {
  const databaseBytes = stats.pageSize * stats.pageCount
  const freeBytes = stats.pageSize * stats.freePages
  return {
    status: 'skipped',
    reason,
    databaseBytesBefore: databaseBytes,
    databaseBytesAfter: databaseBytes,
    freeBytesBefore: freeBytes,
    freeBytesAfter: freeBytes,
    reclaimedBytes: 0,
    durationMs: Date.now() - startedAt
  }
}

/**
 * Rewrites a malformed-size database once after legacy snapshots have been compacted. The call is
 * deliberately conservative: it runs only when free pages dominate a small live database, checks
 * the volume has room for SQLite's temporary copy, and leaves the file untouched on any failure.
 */
const reclaimArtifactDatabaseFreePages = async (
  client: PrismaClient,
  options: ArtifactDatabasePageReclamationOptions = {}
): Promise<ArtifactDatabasePageReclamationReport> => {
  const startedAt = Date.now()
  let before: DatabasePageStats
  try {
    before = await readDatabasePageStats(client)
  } catch (error) {
    return {
      status: 'failed',
      databaseBytesBefore: 0,
      databaseBytesAfter: 0,
      freeBytesBefore: 0,
      freeBytesAfter: 0,
      reclaimedBytes: 0,
      durationMs: Date.now() - startedAt,
      error
    }
  }
  const databaseBytes = before.pageSize * before.pageCount
  const freeBytes = before.pageSize * before.freePages
  const liveBytes = databaseBytes - freeBytes
  const minFreeBytes = options.minFreeBytes ?? MIN_RECLAIM_FREE_BYTES
  const minFreeRatio = options.minFreeRatio ?? MIN_RECLAIM_FREE_RATIO
  if (freeBytes < minFreeBytes || databaseBytes <= 0 || freeBytes / databaseBytes < minFreeRatio) {
    return skippedPageReclamation(before, 'free-space-below-threshold', startedAt)
  }
  const maxLiveBytes = options.maxLiveBytes ?? MAX_RECLAIM_LIVE_BYTES
  if (liveBytes > maxLiveBytes) {
    return skippedPageReclamation(before, 'live-data-too-large', startedAt)
  }
  if (!before.databasePath) {
    return skippedPageReclamation(before, 'database-path-unavailable', startedAt)
  }
  const reserveBytes = options.reserveBytes ?? RECLAIM_FREE_SPACE_RESERVE_BYTES
  const requiredBytes = databaseBytes + Math.max(0, liveBytes) + reserveBytes
  try {
    const availableBytes = await (options.readAvailableBytes ?? readAvailableVolumeBytes)(
      dirname(before.databasePath)
    )
    if (!Number.isFinite(availableBytes) || availableBytes < requiredBytes) {
      return skippedPageReclamation(before, 'insufficient-free-space', startedAt)
    }
  } catch {
    return skippedPageReclamation(before, 'free-space-unavailable', startedAt)
  }

  try {
    await client.$executeRawUnsafe('VACUUM')
    const after = await readDatabasePageStats(client)
    const databaseBytesAfter = after.pageSize * after.pageCount
    return {
      status: 'reclaimed',
      databaseBytesBefore: databaseBytes,
      databaseBytesAfter,
      freeBytesBefore: freeBytes,
      freeBytesAfter: after.pageSize * after.freePages,
      reclaimedBytes: Math.max(0, databaseBytes - databaseBytesAfter),
      durationMs: Date.now() - startedAt
    }
  } catch (error) {
    return {
      status: 'failed',
      databaseBytesBefore: databaseBytes,
      databaseBytesAfter: databaseBytes,
      freeBytesBefore: freeBytes,
      freeBytesAfter: freeBytes,
      reclaimedBytes: 0,
      durationMs: Date.now() - startedAt,
      error
    }
  }
}

const startArtifactExecutionSnapshotCompaction = (
  options: ArtifactExecutionSnapshotCompactionStarterOptions
): (() => void) => {
  const startupDelayMs = boundedDelay(
    options.startupDelayMs,
    DEFAULT_STARTUP_DELAY_MS,
    MAX_STARTUP_DELAY_MS
  )
  let stopped = false
  let timer: NodeJS.Timeout | undefined

  const run = async (): Promise<void> => {
    timer = undefined
    if (stopped) return
    try {
      const client = await options.getClient()
      if (stopped) return
      const report = await compactLegacyArtifactExecutionSnapshots(client, options.compaction)
      if (!stopped) options.onReport?.(report)
      if (stopped) return
      const reclamation = await reclaimArtifactDatabaseFreePages(client, options.reclamation)
      if (!stopped) options.onReclamation?.(reclamation)
    } catch (error) {
      if (!stopped) options.onError?.(error)
    }
  }

  timer = setTimeout(() => void run(), startupDelayMs)
  timer.unref?.()

  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
    timer = undefined
  }
}

export {
  compactLegacyArtifactExecutionSnapshots,
  reclaimArtifactDatabaseFreePages,
  startArtifactExecutionSnapshotCompaction
}
export type {
  ArtifactDatabasePageReclamationOptions,
  ArtifactDatabasePageReclamationReport,
  ArtifactExecutionSnapshotCompactionOptions,
  ArtifactExecutionSnapshotCompactionReport,
  ArtifactExecutionSnapshotCompactionStarterOptions
}

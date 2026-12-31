import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { createLogger } from '@aipoch/diagnostics/node'
import { environmentManifestDirectory } from '@aipoch/environment'
import { decodeArtifactExecutionSnapshotFromStorage } from '../artifacts/provenance-execution-storage'

const log = createLogger('notebook:environment-manifests')
const CHECKSUM_PATTERN = /^[a-f0-9]{64}$/
const DEFAULT_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000
const DEFAULT_MAX_FILES = 512
const DEFAULT_MAX_BYTES = 128 * 1024 * 1024

export type EnvironmentManifestGcResult = {
  scanned: number
  referenced: number
  removed: number
  retainedRecent: number
  bytesFreed: number
  skipped?:
    | 'missing-directory'
    | 'below-threshold'
    | 'unreadable-references'
    | 'unreadable-artifact-references'
}

export type EnvironmentManifestGcOptions = {
  dataRoot: string
  // The application database is the authority for Artifact evidence. Collection must not proceed
  // when it cannot enumerate those references, even if every Notebook run.json is readable.
  databasePath: string
  now?: () => number
  retentionMs?: number
  maxFiles?: number
  maxBytes?: number
}

const isMissing = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')

const addRunChecksums = (value: unknown, referenced: Set<string>): void => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const run = value as Record<string, unknown>
  const direct = run.environmentManifestChecksum
  if (typeof direct === 'string' && CHECKSUM_PATTERN.test(direct)) referenced.add(direct)
  const capture = run.environmentCapture
  if (capture && typeof capture === 'object' && !Array.isArray(capture)) {
    const checksum = (capture as Record<string, unknown>).manifestChecksum
    if (typeof checksum === 'string' && CHECKSUM_PATTERN.test(checksum)) referenced.add(checksum)
  }
}

// Scans every durable Notebook reference: root/frame run.json and the terminal-outbox facts that
// may still be applied after a crash. Any unreadable or malformed reference aborts collection, so a
// transient read failure can never make a live manifest look orphaned.
const collectNotebookReferences = async (dataRoot: string): Promise<Set<string> | undefined> => {
  const referenced = new Set<string>()
  const readDocument = async (path: string): Promise<unknown> =>
    JSON.parse(await readFile(path, 'utf8'))
  const addDocument = async (path: string): Promise<void> => {
    const document = await readDocument(path)
    if (!document || typeof document !== 'object' || Array.isArray(document))
      throw new Error('Invalid Notebook document')
    const runs = (document as Record<string, unknown>).runs
    if (!Array.isArray(runs)) throw new Error('Invalid Notebook document')
    for (const run of runs) addRunChecksums(run, referenced)
  }
  const addOutbox = async (directory: string): Promise<void> => {
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch (error) {
      if (isMissing(error)) return
      throw error
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue
      const fact = await readDocument(join(directory, entry.name))
      if (!fact || typeof fact !== 'object' || Array.isArray(fact))
        throw new Error('Invalid terminal fact')
      addRunChecksums((fact as Record<string, unknown>).run, referenced)
    }
  }
  const scanLane = async (directory: string): Promise<void> => {
    const runPath = join(directory, 'run.json')
    try {
      await stat(runPath)
    } catch (error) {
      if (isMissing(error)) return
      throw error
    }
    await addDocument(runPath)
    await addOutbox(join(directory, '.run-terminal-outbox'))
  }

  try {
    const notebooksRoot = join(dataRoot, 'notebooks')
    let projects
    try {
      projects = await readdir(notebooksRoot, { withFileTypes: true })
    } catch (error) {
      if (isMissing(error)) return referenced
      throw error
    }
    for (const project of projects) {
      if (!project.isDirectory()) continue
      const projectRoot = join(notebooksRoot, project.name)
      let sessions
      try {
        sessions = await readdir(projectRoot, { withFileTypes: true })
      } catch (error) {
        if (isMissing(error)) continue
        throw error
      }
      for (const session of sessions) {
        if (!session.isDirectory()) continue
        const sessionRoot = join(projectRoot, session.name)
        await scanLane(sessionRoot)
        let frames
        try {
          frames = await readdir(join(sessionRoot, 'frames'), { withFileTypes: true })
        } catch (error) {
          if (!isMissing(error)) throw error
          continue
        }
        for (const frame of frames) {
          if (!frame.isDirectory()) continue
          await scanLane(join(sessionRoot, 'frames', frame.name))
        }
      }
    }
    return referenced
  } catch (error) {
    log.warn('Environment manifest collection skipped: Notebook references are unreadable', {
      error: error instanceof Error ? error.message : String(error)
    })
    return undefined
  }
}

// Artifact versions are the second durable owner of Environment manifests. Their evidence and
// execution snapshots live in SQLite; the JSON mirrors are secondary copies. Read the authority
// read-only and retain every checksum-shaped value it contains. This is intentionally broader than
// the current field names so a future provenance field cannot silently expose its manifest to GC.
const collectArtifactReferences = async (
  databasePath: string
): Promise<Set<string> | undefined> => {
  const referenced = new Set<string>()
  let database: import('node:sqlite').DatabaseSync | undefined
  try {
    const sqlite = process.getBuiltinModule('node:sqlite') as
      typeof import('node:sqlite') | undefined
    if (!sqlite) throw new Error('SQLite is unavailable')
    database = new sqlite.DatabaseSync(databasePath, { readOnly: true })
    database.exec('PRAGMA query_only = ON')
    const table = database
      .prepare(
        "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'ArtifactVersion'"
      )
      .get()
    if (!table) throw new Error('ArtifactVersion table is unavailable')
    const statement = database.prepare(
      'SELECT evidenceJson, executionSnapshotJson FROM ArtifactVersion'
    )
    for (const row of statement.iterate()) {
      for (const value of [
        row.evidenceJson,
        decodeArtifactExecutionSnapshotFromStorage(
          typeof row.executionSnapshotJson === 'string' ? row.executionSnapshotJson : undefined
        )
      ]) {
        if (value === null || value === undefined) continue
        if (typeof value !== 'string') throw new Error('Invalid Artifact provenance document')
        for (const match of value.matchAll(/[a-f0-9]{64}/g)) referenced.add(match[0])
      }
    }
    return referenced
  } catch (error) {
    log.warn('Environment manifest collection skipped: Artifact references are unreadable', {
      error: error instanceof Error ? error.message : String(error)
    })
    return undefined
  } finally {
    database?.close()
  }
}

// Content-addressed manifests are immutable evidence. Collection is deliberately conservative:
// it only runs once the store exceeds a size/count budget, never deletes a referenced or recent
// file, and preserves files with unexpected names.
export const collectOrphanedEnvironmentManifests = async (
  options: EnvironmentManifestGcOptions
): Promise<EnvironmentManifestGcResult> => {
  const directory = environmentManifestDirectory(options.dataRoot)
  const retentionMs = options.retentionMs ?? DEFAULT_RETENTION_MS
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  const now = options.now ?? Date.now

  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) {
      return {
        scanned: 0,
        referenced: 0,
        removed: 0,
        retainedRecent: 0,
        bytesFreed: 0,
        skipped: 'missing-directory'
      }
    }
    throw error
  }
  const manifests = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith('.json') &&
        CHECKSUM_PATTERN.test(entry.name.slice(0, -'.json'.length))
    )
    .map((entry) => entry.name)
  if (manifests.length <= maxFiles) {
    return {
      scanned: manifests.length,
      referenced: 0,
      removed: 0,
      retainedRecent: 0,
      bytesFreed: 0,
      skipped: 'below-threshold'
    }
  }

  const details = new Map<string, { size: number; mtimeMs: number }>()
  let totalBytes = 0
  for (const name of manifests) {
    const info = await stat(join(directory, name))
    details.set(name, { size: info.size, mtimeMs: info.mtimeMs })
    totalBytes += info.size
  }
  if (totalBytes <= maxBytes) {
    return {
      scanned: manifests.length,
      referenced: 0,
      removed: 0,
      retainedRecent: 0,
      bytesFreed: 0,
      skipped: 'below-threshold'
    }
  }

  const notebookReferences = await collectNotebookReferences(options.dataRoot)
  if (!notebookReferences) {
    return {
      scanned: manifests.length,
      referenced: 0,
      removed: 0,
      retainedRecent: 0,
      bytesFreed: 0,
      skipped: 'unreadable-references'
    }
  }
  const artifactReferences = await collectArtifactReferences(options.databasePath)
  if (!artifactReferences) {
    return {
      scanned: manifests.length,
      referenced: 0,
      removed: 0,
      retainedRecent: 0,
      bytesFreed: 0,
      skipped: 'unreadable-artifact-references'
    }
  }
  const referenced = new Set([...notebookReferences, ...artifactReferences])
  const referencedManifestCount = manifests.reduce(
    (count, name) => count + (referenced.has(name.slice(0, -'.json'.length)) ? 1 : 0),
    0
  )

  const cutoff = now() - retentionMs
  let removed = 0
  let bytesFreed = 0
  let retainedRecent = 0
  for (const name of manifests) {
    const checksum = name.slice(0, -'.json'.length)
    if (referenced.has(checksum)) continue
    const detail = details.get(name)!
    if (detail.mtimeMs > cutoff) {
      retainedRecent += 1
      continue
    }
    try {
      await rm(join(directory, name))
      removed += 1
      bytesFreed += detail.size
    } catch (error) {
      if (!isMissing(error))
        log.warn('Failed to remove an orphaned Environment manifest', { checksum })
    }
  }
  if (removed > 0) {
    log.info('Collected orphaned Environment manifests', {
      scanned: manifests.length,
      referenced: referencedManifestCount,
      removed,
      bytesFreed
    })
  }
  return {
    scanned: manifests.length,
    referenced: referencedManifestCount,
    removed,
    retainedRecent,
    bytesFreed
  }
}

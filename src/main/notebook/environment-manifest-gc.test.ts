import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'

import { environmentManifestDirectory } from '@aipoch/environment'
import { createRootNotebookLane } from './lane-identity'
import { getNotebookRunJsonPath, getNotebookSessionRoot } from './repository'
import { collectOrphanedEnvironmentManifests } from './environment-manifest-gc'

const projectId = 'project-1'
const sessionId = 'session-1'
const lane = createRootNotebookLane(projectId, sessionId, 'root-frame-session-1')
const checksum = (seed: string): string => seed.repeat(64).slice(0, 64)

let root: string | undefined

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  root = undefined
})

const createRoot = async (): Promise<string> => {
  root = await mkdtemp(join(tmpdir(), 'environment-manifest-gc-'))
  const database = new DatabaseSync(join(root, 'open-science.db'))
  try {
    database.exec('CREATE TABLE ArtifactVersion (evidenceJson TEXT, executionSnapshotJson TEXT)')
  } finally {
    database.close()
  }
  return root
}

const writeArtifactDocuments = (
  dataRoot: string,
  rows: Array<{ evidenceJson?: string; executionSnapshotJson?: string }>
): void => {
  const database = new DatabaseSync(join(dataRoot, 'open-science.db'))
  try {
    const insert = database.prepare(
      'INSERT INTO ArtifactVersion (evidenceJson, executionSnapshotJson) VALUES (?, ?)'
    )
    for (const row of rows) insert.run(row.evidenceJson ?? null, row.executionSnapshotJson ?? null)
  } finally {
    database.close()
  }
}

const writeManifest = async (dataRoot: string, value: string, mtime: Date): Promise<void> => {
  const directory = environmentManifestDirectory(dataRoot)
  await mkdir(directory, { recursive: true })
  const path = join(directory, `${value}.json`)
  await writeFile(path, JSON.stringify({ checksum: value }), 'utf8')
  await utimes(path, mtime, mtime)
}

const writeRunDocument = async (dataRoot: string, run: Record<string, unknown>): Promise<void> => {
  const path = getNotebookRunJsonPath(dataRoot, projectId, sessionId, lane)
  await mkdir(getNotebookSessionRoot(dataRoot, projectId, sessionId, lane), { recursive: true })
  await writeFile(path, JSON.stringify({ projectId, sessionId, runs: [run] }), 'utf8')
}

const oldDate = (): Date => new Date(Date.now() - 90 * 24 * 60 * 60 * 1_000)

describe('environment manifest collection', () => {
  it('removes only old, unreferenced manifests', async () => {
    const dataRoot = await createRoot()
    const referenced = checksum('a')
    const orphan = checksum('b')
    const recent = checksum('c')
    const outboxOnly = checksum('d')
    await writeManifest(dataRoot, referenced, oldDate())
    await writeManifest(dataRoot, orphan, oldDate())
    await writeManifest(dataRoot, recent, new Date())
    await writeManifest(dataRoot, outboxOnly, oldDate())
    await writeRunDocument(dataRoot, {
      runId: 'run-1',
      environmentManifestChecksum: referenced,
      environmentCapture: { state: 'available', manifestChecksum: referenced }
    })
    const outbox = join(
      getNotebookSessionRoot(dataRoot, projectId, sessionId, lane),
      '.run-terminal-outbox'
    )
    await mkdir(outbox, { recursive: true })
    await writeFile(
      join(outbox, 'fact.json'),
      JSON.stringify({ run: { runId: 'run-2', environmentManifestChecksum: outboxOnly } }),
      'utf8'
    )

    const result = await collectOrphanedEnvironmentManifests({
      dataRoot,
      databasePath: join(dataRoot, 'open-science.db'),
      maxFiles: 0,
      maxBytes: 0
    })

    expect(result).toMatchObject({ removed: 1, retainedRecent: 1, referenced: 2 })
    const remaining = (await readdir(environmentManifestDirectory(dataRoot))).sort()
    expect(remaining).toEqual([`${referenced}.json`, `${recent}.json`, `${outboxOnly}.json`].sort())
  })

  it('does nothing when the store is below its budget', async () => {
    const dataRoot = await createRoot()
    await writeManifest(dataRoot, checksum('a'), oldDate())
    const result = await collectOrphanedEnvironmentManifests({
      dataRoot,
      databasePath: join(dataRoot, 'open-science.db'),
      maxFiles: 10
    })
    expect(result.skipped).toBe('below-threshold')
    expect(await readdir(environmentManifestDirectory(dataRoot))).toHaveLength(1)
  })

  it('aborts without deleting anything when a Notebook reference is unreadable', async () => {
    const dataRoot = await createRoot()
    await writeManifest(dataRoot, checksum('a'), oldDate())
    await writeManifest(dataRoot, checksum('b'), oldDate())
    const path = getNotebookRunJsonPath(dataRoot, projectId, sessionId, lane)
    await mkdir(getNotebookSessionRoot(dataRoot, projectId, sessionId, lane), { recursive: true })
    await writeFile(path, '{ not json', 'utf8')

    const result = await collectOrphanedEnvironmentManifests({
      dataRoot,
      databasePath: join(dataRoot, 'open-science.db'),
      maxFiles: 0,
      maxBytes: 0
    })

    expect(result).toMatchObject({ skipped: 'unreadable-references', removed: 0 })
    expect(await readdir(environmentManifestDirectory(dataRoot))).toHaveLength(2)
  })

  it('retains manifests referenced by Artifact evidence and execution snapshots', async () => {
    const dataRoot = await createRoot()
    const evidenceReference = checksum('d')
    const executionReference = checksum('e')
    const orphan = checksum('f')
    await writeManifest(dataRoot, evidenceReference, oldDate())
    await writeManifest(dataRoot, executionReference, oldDate())
    await writeManifest(dataRoot, orphan, oldDate())
    writeArtifactDocuments(dataRoot, [
      {
        evidenceJson: JSON.stringify({
          producer: { environment_manifest_checksum: evidenceReference },
          environment: { source_manifest_checksum: evidenceReference }
        })
      },
      {
        executionSnapshotJson: JSON.stringify({
          futureProvenanceField: executionReference
        })
      }
    ])

    const result = await collectOrphanedEnvironmentManifests({
      dataRoot,
      databasePath: join(dataRoot, 'open-science.db'),
      maxFiles: 0,
      maxBytes: 0
    })

    expect(result).toMatchObject({ removed: 1, referenced: 2 })
    expect((await readdir(environmentManifestDirectory(dataRoot))).sort()).toEqual(
      [`${evidenceReference}.json`, `${executionReference}.json`].sort()
    )
  })

  it('aborts without deleting anything when Artifact references are unreadable', async () => {
    const dataRoot = await createRoot()
    await writeManifest(dataRoot, checksum('a'), oldDate())

    const result = await collectOrphanedEnvironmentManifests({
      dataRoot,
      databasePath: join(dataRoot, 'missing.db'),
      maxFiles: 0,
      maxBytes: 0
    })

    expect(result).toMatchObject({
      skipped: 'unreadable-artifact-references',
      removed: 0
    })
    expect(await readdir(environmentManifestDirectory(dataRoot))).toHaveLength(1)
  })
})

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  environmentManifestChecksum,
  environmentManifestPath,
  serializeEnvironmentManifest
} from '@aipoch/environment'
import type { NotebookEnvironmentManifest, NotebookRunRecord } from '../../shared/notebook'
import { createRootNotebookLane } from './lane-identity'
import { NotebookRunRepository, getNotebookRunJsonPath } from './repository'

const projectId = 'project-1'
const sessionId = 'session-1'
const lane = createRootNotebookLane(projectId, sessionId, 'root-frame-session-1')

let roots: string[] = []

const createStorageRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'open-science-notebook-manifest-'))
  roots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })))
  roots = []
})

const environmentManifest = (marker: string): NotebookEnvironmentManifest => ({
  schemaVersion: 1,
  captureKind: 'completed-run',
  capturedAt: '2026-08-03T00:00:00.000Z',
  installedInventory: {
    capturedAt: '2026-08-03T00:00:00.000Z',
    source: 'full-scan',
    validation: 'full-scan'
  },
  kernelKind: 'python',
  environmentName: 'default-python',
  runtimeSource: 'managed',
  runtimeVersion: marker,
  inventorySources: ['kernel-native'],
  packages: [],
  complete: true,
  captureStatus: 'complete'
})

const publishManifest = async (
  root: string,
  manifest: NotebookEnvironmentManifest
): Promise<string> => {
  const serialized = serializeEnvironmentManifest(manifest)
  const checksum = environmentManifestChecksum(serialized)
  const path = environmentManifestPath(root, checksum)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, serialized, 'utf8')
  return checksum
}

const completedRun = (overrides: Partial<NotebookRunRecord> = {}): NotebookRunRecord => ({
  runId: 'run-1',
  submissionIdentity: 'submission-1',
  submissionFingerprint: 'a'.repeat(64),
  cellId: 'cell-1',
  source: 'agent',
  kernelKind: 'python',
  script: 'print(1)',
  status: 'completed',
  startedAt: 1,
  endedAt: 2,
  text: { stdout: '', stderr: '', traceback: '', plain: [] },
  outputs: [],
  workingFiles: [],
  ...overrides
})

const open = (root: string) =>
  new NotebookRunRepository(root).loadOrCreate({
    projectId,
    sessionId,
    lane,
    workspaceCwd: '/workspace'
  })

const readPersistedDocument = async (root: string): Promise<string> =>
  readFile(getNotebookRunJsonPath(root, projectId, sessionId, lane), 'utf8')

describe('notebook repository environment manifest references', () => {
  it('persists checksum references instead of duplicating shared manifest bodies', async () => {
    const root = await createStorageRoot()
    const repository = new NotebookRunRepository(root)
    await open(root)
    const manifest = environmentManifest('marker-runtime-version')
    const checksum = await publishManifest(root, manifest)
    const capture = { state: 'available' as const, manifestChecksum: checksum }

    await repository.appendRun({
      projectId,
      sessionId,
      lane,
      run: completedRun({
        environmentCapture: capture,
        environmentManifest: manifest,
        environmentManifestChecksum: checksum
      })
    })
    await repository.appendRun({
      projectId,
      sessionId,
      lane,
      run: completedRun({
        runId: 'run-2',
        submissionIdentity: 'submission-2',
        environmentCapture: capture,
        environmentManifest: manifest,
        environmentManifestChecksum: checksum
      })
    })

    const persisted = await readPersistedDocument(root)
    expect(persisted).not.toContain('marker-runtime-version')
    const parsed = JSON.parse(persisted)
    expect(parsed.runs).toHaveLength(2)
    for (const run of parsed.runs) {
      expect(run).not.toHaveProperty('environmentManifest')
      expect(run.environmentManifestChecksum).toBe(checksum)
      expect(run.environmentCapture).toEqual(capture)
    }

    const reopened = await open(root)
    expect(reopened.runs.map((run) => run.environmentManifest)).toEqual([manifest, manifest])
  })

  it('keeps the inline body when an older record has no checksum', async () => {
    const root = await createStorageRoot()
    const repository = new NotebookRunRepository(root)
    await open(root)
    const manifest = environmentManifest('legacy-inline')

    await repository.appendRun({
      projectId,
      sessionId,
      lane,
      run: completedRun({ environmentManifest: manifest })
    })

    const persisted = await readPersistedDocument(root)
    expect(persisted).toContain('legacy-inline')
    const reopened = await open(root)
    expect(reopened.runs[0]?.environmentManifest).toEqual(manifest)
  })

  it('keeps the inline body when the checksum has no published sidecar', async () => {
    const root = await createStorageRoot()
    const repository = new NotebookRunRepository(root)
    await open(root)
    const manifest = environmentManifest('orphan-reference')
    const checksum = environmentManifestChecksum(serializeEnvironmentManifest(manifest))

    await repository.appendRun({
      projectId,
      sessionId,
      lane,
      run: completedRun({
        environmentCapture: { state: 'available', manifestChecksum: checksum },
        environmentManifest: manifest,
        environmentManifestChecksum: checksum
      })
    })

    expect(await readPersistedDocument(root)).toContain('orphan-reference')
    const reopened = await open(root)
    expect(reopened.runs[0]?.environmentManifest).toEqual(manifest)
  })

  it('keeps the inline body when the checksum sidecar is corrupt', async () => {
    const root = await createStorageRoot()
    const repository = new NotebookRunRepository(root)
    await open(root)
    const manifest = environmentManifest('expected-body')
    const checksum = environmentManifestChecksum(serializeEnvironmentManifest(manifest))
    const sidecarPath = environmentManifestPath(root, checksum)
    await mkdir(dirname(sidecarPath), { recursive: true })
    await writeFile(
      sidecarPath,
      serializeEnvironmentManifest(environmentManifest('tampered-body')),
      'utf8'
    )
    const capture = { state: 'available' as const, manifestChecksum: checksum }

    await repository.appendRun({
      projectId,
      sessionId,
      lane,
      run: completedRun({
        environmentCapture: capture,
        environmentManifest: manifest,
        environmentManifestChecksum: checksum
      })
    })

    const persisted = await readPersistedDocument(root)
    expect(persisted).toContain('expected-body')
    const reopened = await open(root)
    expect(reopened.runs[0]?.environmentManifest).toEqual(manifest)
    expect(reopened.runs[0]?.environmentManifestChecksum).toBe(checksum)
    expect(reopened.runs[0]?.environmentCapture).toEqual(capture)
  })

  it('degrades a reference whose sidecar becomes corrupt after it was persisted', async () => {
    const root = await createStorageRoot()
    const repository = new NotebookRunRepository(root)
    await open(root)
    const manifest = environmentManifest('published-body')
    const checksum = await publishManifest(root, manifest)
    const capture = { state: 'available' as const, manifestChecksum: checksum }

    await repository.appendRun({
      projectId,
      sessionId,
      lane,
      run: completedRun({
        environmentCapture: capture,
        environmentManifest: manifest,
        environmentManifestChecksum: checksum
      })
    })
    expect(await readPersistedDocument(root)).not.toContain('published-body')

    await writeFile(
      environmentManifestPath(root, checksum),
      serializeEnvironmentManifest(environmentManifest('tampered-body')),
      'utf8'
    )

    const reopened = await open(root)
    expect(reopened.runs[0]?.environmentManifest).toBeUndefined()
    expect(reopened.runs[0]?.environmentManifestChecksum).toBe(checksum)
    expect(reopened.runs[0]?.environmentCapture).toEqual(capture)
  })

  it('ignores a malformed checksum reference without resolving outside the manifest store', async () => {
    const root = await createStorageRoot()
    const repository = new NotebookRunRepository(root)
    await open(root)
    await repository.appendRun({
      projectId,
      sessionId,
      lane,
      run: completedRun()
    })

    const documentPath = getNotebookRunJsonPath(root, projectId, sessionId, lane)
    const document = JSON.parse(await readFile(documentPath, 'utf8'))
    document.runs[0].environmentManifestChecksum = '../../outside'
    await writeFile(documentPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8')

    const reopened = await open(root)
    expect(reopened.runs[0]?.environmentManifest).toBeUndefined()
    expect(reopened.runs[0]?.environmentManifestChecksum).toBe('../../outside')
  })
})

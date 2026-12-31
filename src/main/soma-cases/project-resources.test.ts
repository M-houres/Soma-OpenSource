import { lstat, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import type { SomaResourceLock } from '../../shared/soma-resource-lock'
import {
  PROJECT_RESOURCES_MISMATCH_MESSAGE,
  PROJECT_RESOURCES_MISSING_MESSAGE
} from '../../shared/public-error'

import {
  assertSomaProjectResourceCompatibility,
  compareSomaProjectResourceLock,
  ensureSomaProjectResourceLock,
  getSomaProjectResourceLockPath,
  listSomaProjectResourceLockBackups,
  previewSomaProjectResourceLock,
  readSomaProjectResourceLock,
  replaceSomaProjectResourceLock,
  rollbackSomaProjectResourceLock,
  SomaProjectResourceLockUnavailableError
} from './project-resources'

const roots: string[] = []

const fixture = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-project-resources-'))
  roots.push(root)
  return root
}

const lock = (version = '1.0.0'): SomaResourceLock => ({
  schemaVersion: 1,
  resources: [
    {
      kind: 'skill',
      id: 'table-1-generator',
      version,
      contentDigest: 'a'.repeat(64),
      source: 'featured',
      snapshotId: 'snapshot-1'
    }
  ]
})

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Soma project resource lock storage', () => {
  it('writes one canonical lock under the project data root', async () => {
    const root = await fixture()
    const result = await ensureSomaProjectResourceLock(root, 'project-1', lock())

    expect(result.status).toBe('created')
    expect(getSomaProjectResourceLockPath(root, 'project-1')).toBe(
      join(root, 'projects', 'project-1', 'resources.lock.yaml')
    )
    expect(await readSomaProjectResourceLock(root, 'project-1')).toEqual(lock())
    expect((await lstat(getSomaProjectResourceLockPath(root, 'project-1'))).isFile()).toBe(true)
  })

  it('reuses an identical lock and rejects a conflicting one', async () => {
    const root = await fixture()
    await ensureSomaProjectResourceLock(root, 'project-1', lock())

    await expect(ensureSomaProjectResourceLock(root, 'project-1', lock())).resolves.toMatchObject({
      status: 'existing'
    })
    await expect(ensureSomaProjectResourceLock(root, 'project-1', lock('1.1.0'))).rejects.toThrow(
      'already exists with different resources'
    )
  })

  it('reports compatibility against the available catalog', async () => {
    const root = await fixture()
    await ensureSomaProjectResourceLock(root, 'project-1', lock())

    const current = await compareSomaProjectResourceLock(root, 'project-1', lock())
    expect(current).toMatchObject({ compatible: true, checked: 1 })

    const changed = await compareSomaProjectResourceLock(root, 'project-1', lock('1.1.0'))
    expect(changed).toMatchObject({ compatible: false, checked: 1 })
    expect(changed?.versionMismatch).toHaveLength(1)
  })

  it('atomically replaces an existing lock only after an explicit refresh', async () => {
    const root = await fixture()
    await ensureSomaProjectResourceLock(root, 'project-1', lock())

    const replaced = await replaceSomaProjectResourceLock(root, 'project-1', lock('1.1.0'))
    expect(replaced).toMatchObject({ status: 'updated' })
    expect(await readSomaProjectResourceLock(root, 'project-1')).toEqual(lock('1.1.0'))
    const projectRoot = join(root, 'projects', 'project-1')
    const backups = (await readdir(projectRoot)).filter((name) =>
      name.startsWith('resources.lock.yaml.bak-')
    )
    expect(backups).toHaveLength(1)
    expect(await readFile(join(projectRoot, backups[0]!), 'utf8')).toContain('1.0.0')

    await expect(
      replaceSomaProjectResourceLock(root, 'project-1', lock('1.1.0'))
    ).resolves.toMatchObject({ status: 'unchanged' })
  })

  it('previews additions, removals, and version changes without writing', async () => {
    const root = await fixture()
    await ensureSomaProjectResourceLock(root, 'project-1', lock())
    const next: SomaResourceLock = {
      schemaVersion: 1,
      resources: [
        { ...lock('1.1.0').resources[0]! },
        {
          kind: 'connector',
          id: 'pubmed',
          version: '2.0.0',
          toolSchemaHash: 'c'.repeat(64)
        }
      ]
    }

    const preview = await previewSomaProjectResourceLock(root, 'project-1', next)
    expect(preview).toMatchObject({
      status: 'preview',
      currentResourceCount: 1,
      nextResourceCount: 2
    })
    expect(preview.changes).toEqual([
      expect.objectContaining({
        kind: 'connector',
        id: 'pubmed',
        change: 'added',
        availableVersion: '2.0.0'
      }),
      expect.objectContaining({
        kind: 'skill',
        id: 'table-1-generator',
        change: 'version',
        lockedVersion: '1.0.0',
        availableVersion: '1.1.0'
      })
    ])
    expect(await readSomaProjectResourceLock(root, 'project-1')).toEqual(lock())
  })

  it('lists retained snapshots and restores the previous lock explicitly', async () => {
    const root = await fixture()
    await ensureSomaProjectResourceLock(root, 'project-1', lock())
    const replaced = await replaceSomaProjectResourceLock(root, 'project-1', lock('1.1.0'))
    expect(replaced.backupName).toMatch(/^resources\.lock\.yaml\.bak-/u)
    expect(await listSomaProjectResourceLockBackups(root, 'project-1')).toEqual([
      replaced.backupName
    ])

    const restored = await rollbackSomaProjectResourceLock(
      root,
      'project-1',
      replaced.backupName
    )
    expect(restored.status).toBe('updated')
    expect(await readSomaProjectResourceLock(root, 'project-1')).toEqual(lock())
  })

  it('does not create a lock through the explicit refresh path', async () => {
    const root = await fixture()
    await expect(
      replaceSomaProjectResourceLock(root, 'project-1', lock())
    ).rejects.toThrow('does not exist')
    expect(await readSomaProjectResourceLock(root, 'project-1')).toBeNull()
  })

  it('refuses to assert compatibility when a Project has no lock', async () => {
    const root = await fixture()

    const failure = await assertSomaProjectResourceCompatibility(root, 'project-1', lock()).catch(
      (error: unknown) => error
    )
    expect(failure).toBeInstanceOf(SomaProjectResourceLockUnavailableError)
    const error = failure as SomaProjectResourceLockUnavailableError
    expect(error.projectId).toBe('project-1')
    expect(error.compatibility).toBeNull()
    expect(error.differences).toEqual([{ code: 'lock-missing' }])
    expect(error.resources).toEqual([])
    expect(error.message).toBe(PROJECT_RESOURCES_MISSING_MESSAGE)
  })

  it('asserts compatible locks and rejects version or content drift with diagnostics', async () => {
    const root = await fixture()
    await ensureSomaProjectResourceLock(root, 'project-1', lock())

    await expect(
      assertSomaProjectResourceCompatibility(root, 'project-1', lock())
    ).resolves.toMatchObject({ compatible: true, checked: 1 })

    const versionFailure = await assertSomaProjectResourceCompatibility(
      root,
      'project-1',
      lock('1.1.0')
    ).catch((error: unknown) => error)
    expect(versionFailure).toBeInstanceOf(SomaProjectResourceLockUnavailableError)
    const versionError = versionFailure as SomaProjectResourceLockUnavailableError
    expect(versionError.projectId).toBe('project-1')
    expect(versionError.differences).toEqual([
      expect.objectContaining({
        code: 'version-mismatch',
        resource: { kind: 'skill', id: 'table-1-generator' }
      })
    ])
    expect(versionError.message).toBe(PROJECT_RESOURCES_MISMATCH_MESSAGE)

    const contentChanged: SomaResourceLock = {
      ...lock(),
      resources: [{ ...lock().resources[0]!, contentDigest: 'b'.repeat(64) }]
    }
    const contentFailure = await assertSomaProjectResourceCompatibility(
      root,
      'project-1',
      contentChanged
    ).catch((error: unknown) => error)
    expect(contentFailure).toBeInstanceOf(SomaProjectResourceLockUnavailableError)
    const contentError = contentFailure as SomaProjectResourceLockUnavailableError
    expect(contentError.differences).toEqual([
      expect.objectContaining({
        code: 'schema-mismatch',
        resource: { kind: 'skill', id: 'table-1-generator' }
      })
    ])
    expect(contentError.message).toBe(PROJECT_RESOURCES_MISMATCH_MESSAGE)
  })

  it('rejects unsafe project ids and malformed locks', async () => {
    const root = await fixture()
    await expect(ensureSomaProjectResourceLock(root, '../escape', lock())).rejects.toThrow(
      'not a safe storage path segment'
    )

    await ensureSomaProjectResourceLock(root, 'project-1', lock())
    await writeFile(getSomaProjectResourceLockPath(root, 'project-1'), 'not: [valid', 'utf8')
    await expect(readSomaProjectResourceLock(root, 'project-1')).rejects.toThrow()
  })

  it('rejects a symlinked lock file', async () => {
    const root = await fixture()
    await ensureSomaProjectResourceLock(root, 'project-1', lock())
    const path = getSomaProjectResourceLockPath(root, 'project-1')
    const outside = join(root, 'outside.yaml')
    await writeFile(outside, await readFile(path, 'utf8'), 'utf8')
    await rm(path)
    try {
      await symlink(outside, path, 'file')
    } catch {
      return
    }
    await expect(readSomaProjectResourceLock(root, 'project-1')).rejects.toThrow(
      'not a regular file'
    )
  })
})

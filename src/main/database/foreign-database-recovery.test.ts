import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { LIVE_DATABASE_FILES, quarantineForeignDatabase } from './foreign-database-recovery'

const fsControl = vi.hoisted(() => ({ failManifestWrite: false }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    writeFile: (async (
      path: Parameters<typeof actual.writeFile>[0],
      data: Parameters<typeof actual.writeFile>[1],
      options?: Parameters<typeof actual.writeFile>[2]
    ) => {
      if (fsControl.failManifestWrite && String(path).endsWith('backup-manifest.json')) {
        const error = new Error('No space left on device') as NodeJS.ErrnoException
        error.code = 'ENOSPC'
        throw error
      }
      return actual.writeFile(path, data, options)
    }) as typeof actual.writeFile
  }
})

const roots: string[] = []

const makeRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-foreign-db-'))
  roots.push(root)
  return root
}

const writeLiveSet = async (root: string): Promise<void> => {
  await Promise.all(
    LIVE_DATABASE_FILES.map((name, index) =>
      writeFile(join(root, name), `contents-${index}-${name}`, 'utf8')
    )
  )
}

afterEach(async () => {
  fsControl.failManifestWrite = false
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('quarantineForeignDatabase', () => {
  it('moves the database and every sidecar into one timestamped backup', async () => {
    const root = await makeRoot()
    await writeLiveSet(root)

    const result = await quarantineForeignDatabase({
      configRoot: root,
      now: new Date('2026-11-28T12:34:56.789Z'),
      randomId: () => 'abcdef12-3456-4789-8abc-def012345678'
    })

    expect(result.backupDirectory).toBe(
      join(root, 'open-science.foreign-backup-2026-11-28T12-34-56-789Z-abcdef12')
    )
    expect(result.movedFiles).toEqual(LIVE_DATABASE_FILES)
    expect((await readdir(result.backupDirectory)).sort()).toEqual(
      [...LIVE_DATABASE_FILES, 'backup-manifest.json'].sort()
    )

    for (const [index, name] of LIVE_DATABASE_FILES.entries()) {
      await expect(stat(join(root, name))).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(readFile(join(result.backupDirectory, name), 'utf8')).resolves.toBe(
        `contents-${index}-${name}`
      )
    }

    expect(
      JSON.parse(await readFile(join(result.backupDirectory, 'backup-manifest.json'), 'utf8'))
    ).toEqual({
      schema: 1,
      reason: 'database_history_invalid',
      createdAt: '2026-11-28T12:34:56.789Z',
      sourceDirectory: root,
      files: LIVE_DATABASE_FILES.map((name, index) => ({
        name,
        size: Buffer.byteLength(`contents-${index}-${name}`)
      }))
    })
  })

  it('rolls every moved file back when the backup manifest cannot be written', async () => {
    const root = await makeRoot()
    await writeLiveSet(root)
    fsControl.failManifestWrite = true

    await expect(
      quarantineForeignDatabase({
        configRoot: root,
        randomId: () => 'deadbeef-0000-4000-8000-000000000000'
      })
    ).rejects.toMatchObject({ code: 'ENOSPC' })

    expect((await readdir(root)).sort()).toEqual([...LIVE_DATABASE_FILES].sort())
    for (const [index, name] of LIVE_DATABASE_FILES.entries()) {
      await expect(readFile(join(root, name), 'utf8')).resolves.toBe(`contents-${index}-${name}`)
    }
  })

  it('refuses to move anything when a live entry is not a regular file', async () => {
    const root = await makeRoot()
    await writeLiveSet(root)
    await rm(join(root, 'open-science.db-wal'))
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(root, 'open-science.db-wal'))

    await expect(quarantineForeignDatabase({ configRoot: root })).rejects.toThrow(
      'not a regular file'
    )
    await expect(readFile(join(root, 'open-science.db'), 'utf8')).resolves.toBe(
      'contents-0-open-science.db'
    )
    expect((await readdir(root)).sort()).toEqual([...LIVE_DATABASE_FILES].sort())
  })

  it('refuses to run when the live database itself is missing', async () => {
    const root = await makeRoot()
    await writeFile(join(root, 'open-science.db-wal'), 'orphan', 'utf8')

    await expect(quarantineForeignDatabase({ configRoot: root })).rejects.toThrow(
      'live Soma database was not found'
    )
    await expect(readFile(join(root, 'open-science.db-wal'), 'utf8')).resolves.toBe('orphan')
  })
})

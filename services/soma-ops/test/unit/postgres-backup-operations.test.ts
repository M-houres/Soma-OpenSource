import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  acquireBackupLock,
  decryptBackup,
  pruneBackupArchives,
  writeBackupArtifact,
  writeEncryptedBackupStream
} from '../../scripts/postgres-backup.js'

const PASSPHRASE = 'test-only-passphrase-with-32-characters'

describe('PostgreSQL backup operations', () => {
  let directory: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'soma-postgres-backup-'))
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('publishes an encrypted artifact with authenticated metadata and no partial file', async () => {
    const archivePath = join(directory, 'soma_ops-test.soma-pgbackup')
    const payload = Buffer.from('authenticated custom-format payload', 'utf8')
    const result = await writeBackupArtifact({
      outputPath: archivePath,
      payload,
      passphrase: PASSPHRASE,
      source: { container: 'postgres-test', database: 'soma_ops', user: 'soma' },
      transport: 'docker',
      pgDumpVersion: 'pg_dump (PostgreSQL) 16.15'
    })

    const archive = await readFile(archivePath)
    const digest = createHash('sha256').update(archive).digest('hex')
    expect(digest).toBe(result.manifest.archiveSha256)
    expect(archive.length).toBe(result.manifest.archiveBytes)
    expect(result.manifest.transport).toBe('docker')
    expect(decryptBackup({ archive, passphrase: PASSPHRASE }).equals(payload)).toBe(true)
    expect((await readdir(directory)).some((name) => name.includes('.partial-'))).toBe(false)
  })

  it('removes the partial archive when streaming fails', async () => {
    const archivePath = join(directory, 'soma_ops-failed.soma-pgbackup')
    await expect(
      writeEncryptedBackupStream({
        outputPath: archivePath,
        passphrase: PASSPHRASE,
        source: { container: 'direct', database: 'soma_ops' },
        writePayload: async (sink) => {
          await sink(Buffer.from('partial payload'))
          throw new Error('simulated pg_dump failure')
        }
      })
    ).rejects.toThrow('simulated pg_dump failure')

    expect((await readdir(directory)).filter((name) => name.includes('soma_ops-failed'))).toEqual(
      []
    )
  })

  it('prevents concurrent backups and releases the lock safely', async () => {
    const lock = await acquireBackupLock(directory)
    await expect(acquireBackupLock(directory)).rejects.toThrow('Another backup is already running')
    await lock.release()

    const nextLock = await acquireBackupLock(directory)
    await nextLock.release()
  })

  it('reclaims a stale lock without deleting an active lock', async () => {
    const lockPath = join(directory, '.soma-pgbackup.lock')
    await writeFile(lockPath, 'stale\n', { mode: 0o600 })
    const staleTime = new Date(Date.now() - 25 * 60 * 60 * 1000)
    await utimes(lockPath, staleTime, staleTime)

    const lock = await acquireBackupLock(directory)
    await lock.release()
    await expect(readFile(lockPath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('retains only the configured number of complete backup sets', async () => {
    const database = 'soma_ops'
    const now = new Date('2026-10-23T00:00:00.000Z')
    const names = [
      `${database}-2026-10-20T00-00-00-000Z-old.soma-pgbackup`,
      `${database}-2026-10-21T00-00-00-000Z-middle.soma-pgbackup`,
      `${database}-2026-10-22T00-00-00-000Z-new.soma-pgbackup`
    ]

    for (const [index, name] of names.entries()) {
      const path = join(directory, name)
      await writeFile(path, `archive-${String(index)}`)
      await writeFile(`${path}.sha256`, 'digest\n')
      await writeFile(`${path}.manifest.json`, '{}\n')
      const modified = new Date(now.getTime() - (names.length - index) * 60 * 60 * 1000)
      await utimes(path, modified, modified)
    }
    await writeFile(join(directory, 'unrelated.txt'), 'keep')

    const removed = await pruneBackupArchives({
      directory,
      database,
      retentionCount: 2,
      retentionDays: 30,
      now,
      protectPath: join(directory, names[2] as string)
    })

    expect(removed).toEqual([names[0]])
    const remaining = await readdir(directory)
    expect(remaining).toContain(names[1])
    expect(remaining).toContain(names[2])
    expect(remaining).not.toContain(`${names[0]}.sha256`)
    expect(remaining).not.toContain(`${names[0]}.manifest.json`)
    expect(remaining).toContain('unrelated.txt')
  })

  it('prunes backup sets older than the retention window', async () => {
    const database = 'soma_ops'
    const now = new Date('2026-10-23T00:00:00.000Z')
    const oldName = `${database}-2026-08-01T00-00-00-000Z-old.soma-pgbackup`
    const newName = `${database}-2026-10-22T00-00-00-000Z-new.soma-pgbackup`
    await mkdir(directory, { recursive: true })
    for (const name of [oldName, newName]) {
      await writeFile(join(directory, name), 'archive')
    }
    const oldTime = new Date('2026-08-01T00:00:00.000Z')
    await utimes(join(directory, oldName), oldTime, oldTime)

    const removed = await pruneBackupArchives({
      directory,
      database,
      retentionCount: 30,
      retentionDays: 30,
      now,
      protectPath: join(directory, newName)
    })

    expect(removed).toEqual([oldName])
    expect(await readdir(directory)).toContain(newName)
  })
})

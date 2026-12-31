import { createHash } from 'node:crypto'
import {
  access,
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { createLogger } from '@aipoch/diagnostics/node'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BACKUP_RESTORE_CONFIRMATION } from '../../shared/backup'
import { applyPendingRestore, LocalBackupService } from './backup-service'

const DAY = 24 * 60 * 60 * 1_000

type Fixture = {
  root: string
  configRoot: string
  dataRoot: string
  backupRoot: string
  service: LocalBackupService
  setNow: (value: number) => void
}

const exists = async (path: string): Promise<boolean> => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')
const inodeKey = (metadata: Awaited<ReturnType<typeof stat>>): string =>
  `${metadata.dev}:${metadata.ino}`

const createDatabase = (path: string, value: string): void => {
  const database = new DatabaseSync(path)
  try {
    database.exec('CREATE TABLE notes (body TEXT NOT NULL)')
    database.prepare('INSERT INTO notes (body) VALUES (?)').run(value)
  } finally {
    database.close()
  }
}

const readDatabaseValue = (path: string): string => {
  const database = new DatabaseSync(path, { readOnly: true })
  try {
    return (database.prepare('SELECT body FROM notes').get() as { body: string }).body
  } finally {
    database.close()
  }
}

const writeFixtureFile = async (path: string, value: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, value, 'utf8')
}

const createFixture = async (): Promise<Fixture> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-backup-'))
  const configRoot = join(root, 'config')
  const dataRoot = join(root, 'data')
  const backupRoot = join(root, 'backups')
  await mkdir(configRoot, { recursive: true })
  await mkdir(dataRoot, { recursive: true })
  let now = Date.parse('2026-11-01T08:00:00.000Z')
  const service = new LocalBackupService({
    configRoot,
    appVersion: '1.0.2',
    dataRoot: () => dataRoot,
    now: () => now,
    logger: createLogger('backup-test')
  })
  const configured = await service.setDirectory(backupRoot)
  if (!configured.ok) throw new Error(configured.error)
  await createDatabase(join(configRoot, 'open-science.db'), 'first')
  await writeFixtureFile(
    join(configRoot, 'settings.json'),
    `${JSON.stringify({ dataRoot, localePreference: 'zh-Hans' }, null, 2)}\n`
  )
  await writeFixtureFile(join(configRoot, 'skills', 'custom', 'SKILL.md'), '# Custom skill\n')
  await writeFixtureFile(
    join(configRoot, 'sessions', 'project-1', 's1.json'),
    '{"id":"s1","messages":[{"role":"user","content":"backup me"}]}\n'
  )
  await writeFixtureFile(join(dataRoot, 'projects', 'project-1', 'session.json'), '{"id":"s1"}\n')
  await writeFixtureFile(join(dataRoot, 'uploads', 'input.txt'), 'research input\n')
  await writeFixtureFile(join(dataRoot, 'compute', 'cache.bin'), 'rebuild me\n')
  await writeFixtureFile(join(dataRoot, 'models', 'model.gguf'), 'large model\n')
  await writeFixtureFile(join(dataRoot, 'pdf-structure', 'index.json'), '{"pages":1}\n')
  await writeFixtureFile(join(dataRoot, 'runtime', 'env.txt'), 'runtime environment\n')
  return {
    root,
    configRoot,
    dataRoot,
    backupRoot,
    service,
    setNow: (value) => {
      now = value
    }
  }
}

let fixture: Fixture

beforeEach(async () => {
  fixture = await createFixture()
})

afterEach(async () => {
  fixture.service.dispose()
  await rm(fixture.root, { recursive: true, force: true })
})

describe('LocalBackupService', () => {
  it('writes a consistent database snapshot with settings, custom skills, and user data', async () => {
    fixture.setNow(Date.parse('2026-11-01T08:00:00.000Z'))
    const result = await fixture.service.run('manual')

    expect(result.ok).toBe(true)
    expect(result.status.archives).toHaveLength(1)
    const archive = result.status.archives[0]
    const archiveRoot = join(fixture.backupRoot, archive.id)
    const manifest = JSON.parse(await readFile(join(archiveRoot, 'manifest.json'), 'utf8')) as {
      files: Array<{ path: string; sizeBytes: number; sha256: string }>
      database: string
    }
    const paths = manifest.files.map((entry) => entry.path)
    expect(paths).toContain('config/open-science.db')
    expect(paths).toContain('config/settings.json')
    expect(paths).toContain('config/skills/custom/SKILL.md')
    expect(paths).toContain('config/sessions/project-1/s1.json')
    expect(paths).toContain('data/projects/project-1/session.json')
    expect(paths).toContain('data/uploads/input.txt')
    expect(paths.some((path) => path.startsWith('data/compute/'))).toBe(false)
    expect(paths.some((path) => path.startsWith('data/models/'))).toBe(false)
    expect(paths.some((path) => path.startsWith('data/pdf-structure/'))).toBe(false)
    expect(paths.some((path) => path.startsWith('data/runtime/'))).toBe(false)
    expect(readDatabaseValue(join(archiveRoot, manifest.database))).toBe('first')
    for (const entry of manifest.files) {
      const file = await readFile(join(archiveRoot, entry.path))
      expect(file.byteLength).toBe(entry.sizeBytes)
      expect(sha256(file)).toBe(entry.sha256)
    }
  })

  it('preserves hardlinked evidence in archives and restored staging', async () => {
    const evidenceRoot = join(fixture.dataRoot, 'execution-file-evidence', 'project-1', 'blobs')
    const first = join(evidenceRoot, 'sha256-a')
    const second = join(evidenceRoot, 'sha256-b')
    await writeFixtureFile(first, 'shared evidence bytes\n')
    await link(first, second)

    const result = await fixture.service.run('manual')
    expect(result.ok).toBe(true)
    const archive = result.status.archives[0]
    const archiveRoot = join(fixture.backupRoot, archive.id)
    const archivedFirst = await stat(
      join(archiveRoot, 'data', 'execution-file-evidence', 'project-1', 'blobs', 'sha256-a')
    )
    const archivedSecond = await stat(
      join(archiveRoot, 'data', 'execution-file-evidence', 'project-1', 'blobs', 'sha256-b')
    )
    expect(inodeKey(archivedFirst)).toBe(inodeKey(archivedSecond))

    const manifest = JSON.parse(await readFile(join(archiveRoot, 'manifest.json'), 'utf8')) as {
      physicalSizeBytes: number
      files: Array<{ sizeBytes: number }>
    }
    const logicalSize = manifest.files.reduce((total, entry) => total + entry.sizeBytes, 0)
    expect(manifest.physicalSizeBytes).toBe(archive.sizeBytes)
    expect(archive.sizeBytes).toBeLessThan(logicalSize)

    await fixture.service.prepareRestore({
      id: archive.id,
      confirmation: BACKUP_RESTORE_CONFIRMATION
    })
    const stagingRoot = join(dirname(fixture.dataRoot), `.soma-restore-${archive.id}`)
    const restoredFirst = await stat(
      join(stagingRoot, 'execution-file-evidence', 'project-1', 'blobs', 'sha256-a')
    )
    const restoredSecond = await stat(
      join(stagingRoot, 'execution-file-evidence', 'project-1', 'blobs', 'sha256-b')
    )
    expect(inodeKey(restoredFirst)).toBe(inodeKey(restoredSecond))
  })

  it('rejects relative, data-root, and data-root-nested backup folders', async () => {
    expect((await fixture.service.setDirectory('relative-backups')).ok).toBe(false)
    expect((await fixture.service.setDirectory(fixture.dataRoot)).ok).toBe(false)
    expect((await fixture.service.setDirectory(join(fixture.dataRoot, 'backups'))).ok).toBe(false)

    const result = await fixture.service.setDirectory(fixture.backupRoot)
    expect(result.ok).toBe(true)
    expect(result.status.directory).toBe(fixture.backupRoot)
  })

  it('detects a changed file by its recorded size or checksum', async () => {
    const result = await fixture.service.run('manual')
    expect(result.ok).toBe(true)
    const id = result.status.archives[0].id
    const file = join(fixture.backupRoot, id, 'data', 'uploads', 'input.txt')
    await writeFile(file, 'tampered research input\n', 'utf8')

    await expect(fixture.service.verifyArchive(id)).rejects.toThrow(/mismatch/u)
  })

  it('rejects an archive whose directory entry escapes through a symbolic link', async () => {
    const result = await fixture.service.run('manual')
    expect(result.ok).toBe(true)
    const id = result.status.archives[0].id
    const archiveRoot = join(fixture.backupRoot, id)
    const uploads = join(archiveRoot, 'data', 'uploads')
    const outsideUploads = join(fixture.root, 'outside-uploads')
    await mkdir(outsideUploads, { recursive: true })
    await writeFile(join(outsideUploads, 'input.txt'), 'research input\n', 'utf8')
    await rm(uploads, { recursive: true, force: true })
    await symlink(outsideUploads, uploads, 'junction')

    await expect(fixture.service.verifyArchive(id)).rejects.toThrow(/symbolic link/u)
  })

  it('keeps seven daily backups plus at most one backup per week', async () => {
    const start = Date.parse('2026-09-01T08:00:00.000Z')
    for (let day = 0; day < 45; day += 1) {
      fixture.setNow(start + day * DAY)
      const result = await fixture.service.run('automatic')
      expect(result.ok).toBe(true)
    }

    const status = await fixture.service.getStatus()
    const automatic = status.archives.filter((archive) => archive.kind === 'automatic')
    expect(automatic).toHaveLength(11)
    const weekly = automatic.slice(7)
    const weekKeys = weekly.map((archive) => {
      const date = new Date(archive.createdAt)
      const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
      const day = utc.getUTCDay() || 7
      utc.setUTCDate(utc.getUTCDate() + 4 - day)
      const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
      const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / DAY + 1) / 7)
      return `${utc.getUTCFullYear()}-${week}`
    })
    expect(new Set(weekKeys).size).toBe(weekly.length)
  })

  it('reports a failed backup without rejecting the caller', async () => {
    await rm(join(fixture.configRoot, 'open-science.db'))
    const result = await fixture.service.run('manual')

    expect(result.ok).toBe(false)
    expect(result.status.warning).toBe('failed')
    expect(result.status.lastError).toBeTruthy()
    expect(await exists(join(fixture.backupRoot, 'nonexistent'))).toBe(false)
  })

  it('stages a restore, keeps a safety copy, and updates the data root before the next start', async () => {
    const backedUp = await fixture.service.run('manual')
    expect(backedUp.ok).toBe(true)
    const id = backedUp.status.archives[0].id

    await writeFixtureFile(
      join(fixture.dataRoot, 'projects', 'project-1', 'session.json'),
      '{"id":"s2"}\n'
    )
    await writeFixtureFile(
      join(fixture.configRoot, 'sessions', 'project-1', 's1.json'),
      '{"id":"s1","messages":[{"role":"user","content":"changed"}]}\n'
    )
    await writeFile(join(fixture.configRoot, 'settings.json'), '{"dataRoot":"changed"}\n', 'utf8')
    const preparation = await fixture.service.prepareRestore({
      id,
      confirmation: BACKUP_RESTORE_CONFIRMATION
    })
    expect(preparation.id).toBe(id)
    expect(await exists(join(fixture.configRoot, 'restore-pending.json'))).toBe(true)

    await applyPendingRestore(fixture.configRoot)

    expect(
      await readFile(join(fixture.dataRoot, 'projects', 'project-1', 'session.json'), 'utf8')
    ).toBe('{"id":"s1"}\n')
    expect(
      await readFile(join(fixture.configRoot, 'sessions', 'project-1', 's1.json'), 'utf8')
    ).toContain('backup me')
    const settings = JSON.parse(
      await readFile(join(fixture.configRoot, 'settings.json'), 'utf8')
    ) as {
      dataRoot: string
    }
    expect(settings.dataRoot).toBe(fixture.dataRoot)
    expect(await exists(join(fixture.configRoot, 'restore-pending.json'))).toBe(false)
    const safetyDirectories = await readdir(join(fixture.configRoot, 'restore-safety'))
    expect(safetyDirectories).toContain(id)
    expect(await exists(join(dirname(fixture.dataRoot), `.soma-pre-restore-${id}`))).toBe(true)
  })

  it('discards a staged restore when the relaunch path fails', async () => {
    const backedUp = await fixture.service.run('manual')
    expect(backedUp.ok).toBe(true)
    const id = backedUp.status.archives[0].id
    await fixture.service.prepareRestore({ id, confirmation: BACKUP_RESTORE_CONFIRMATION })

    await fixture.service.discardPreparedRestore(id)

    expect(await exists(join(fixture.configRoot, 'restore-pending.json'))).toBe(false)
    expect(await exists(join(fixture.configRoot, 'restore-staging', id))).toBe(false)
    expect(await exists(join(dirname(fixture.dataRoot), `.soma-restore-${id}`))).toBe(false)
  })

  it('does not leave a restore marker when archive verification fails', async () => {
    const backedUp = await fixture.service.run('manual')
    expect(backedUp.ok).toBe(true)
    const id = backedUp.status.archives[0].id
    await writeFile(
      join(fixture.backupRoot, id, 'data', 'uploads', 'input.txt'),
      'changed after verification\n',
      'utf8'
    )

    await expect(
      fixture.service.prepareRestore({ id, confirmation: BACKUP_RESTORE_CONFIRMATION })
    ).rejects.toThrow(/mismatch/u)
    expect(await exists(join(fixture.configRoot, 'restore-pending.json'))).toBe(false)
  })
})

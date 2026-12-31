import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterAll, afterEach, describe, expect, it } from 'vitest'

const script = resolve('scripts/support/backup-and-reset-soma-database.ps1')
const roots: string[] = []
const wrapperRoot = realpathSync.native(
  mkdtempSync(join(tmpdir(), 'soma-database-support-wrapper-'))
)
const wrapper = join(wrapperRoot, 'run-without-running-soma.ps1')
writeFileSync(
  wrapper,
  [
    'function Get-Process {',
    '  Microsoft.PowerShell.Management\\Get-Process @args |',
    "    Where-Object { $_.ProcessName -notmatch '^(soma|soma-desktop|open-science|open-science-desktop)$' }",
    '}',
    `& '${script.replaceAll("'", "''")}' @args`,
    'exit $LASTEXITCODE',
    ''
  ].join('\n')
)

const fixture = (): { root: string; data: string; backup: string } => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'soma-database-support-')))
  roots.push(root)
  const data = join(root, 'data with space')
  mkdirSync(join(data, 'attachments'), { recursive: true })
  writeFileSync(join(data, 'open-science.db'), 'db-content')
  writeFileSync(join(data, 'open-science.db-wal'), 'wal-content')
  writeFileSync(join(data, 'open-science.db-shm'), 'shm-content')
  writeFileSync(join(data, 'open-science.db-journal'), 'journal-content')
  writeFileSync(join(data, 'attachments', 'paper.pdf'), 'pdf-content')
  return { root, data, backup: join(root, 'backup with space') }
}

const run = (args: string[], timeout = 120_000): SpawnSyncReturns<string> =>
  spawnSync(
    join(process.env.SystemRoot!, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', wrapper, ...args],
    { encoding: 'utf8', timeout, windowsHide: true }
  )

const sha256 = (path: string): string =>
  createHash('sha256').update(readFileSync(path)).digest('hex')

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

afterAll(() => {
  rmSync(wrapperRoot, { recursive: true, force: true })
})

describe.skipIf(process.platform !== 'win32')('Soma foreign database support tool', () => {
  it('previews without changing the data directory', () => {
    const f = fixture()
    const result = run(['-DataRoot', f.data, '-BackupRoot', f.backup])

    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(result.stdout).toContain('Preview only. Nothing was changed.')
    expect(existsSync(join(f.data, 'open-science.db'))).toBe(true)
    expect(existsSync(f.backup)).toBe(false)
  }, 120_000)

  it('creates a verified full backup before moving the complete database set', () => {
    const f = fixture()
    const result = run(['-DataRoot', f.data, '-BackupRoot', f.backup, '-Apply', '-Force'])

    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(result.stdout).toContain('Done. No user file was deleted.')
    expect(existsSync(join(f.data, 'open-science.db'))).toBe(false)

    const quarantine = readdirSync(f.data).find((name) =>
      name.startsWith('open-science.foreign-backup-')
    )!
    expect(quarantine).toBeTruthy()
    for (const name of [
      'open-science.db',
      'open-science.db-wal',
      'open-science.db-shm',
      'open-science.db-journal'
    ]) {
      expect(existsSync(join(f.data, quarantine, name))).toBe(true)
    }
    expect(existsSync(join(f.data, quarantine, 'quarantine-manifest.json'))).toBe(true)

    const recovery = readdirSync(f.backup).find((name) => name.startsWith('soma-recovery-'))!
    const backupDirectory = join(f.backup, recovery)
    const manifest = JSON.parse(readFileSync(join(backupDirectory, 'manifest.json'), 'utf8')) as {
      schema: number
      kind: string
      sourceDirectory: string
      files: { relativePath: string; length: number; sha256: string }[]
    }
    expect(manifest.schema).toBe(1)
    expect(manifest.kind).toBe('soma-database-full-backup')
    expect(manifest.sourceDirectory).toBe(f.data)
    expect(manifest.files.map((file) => file.relativePath).sort()).toEqual([
      'attachments\\paper.pdf',
      'open-science.db',
      'open-science.db-journal',
      'open-science.db-shm',
      'open-science.db-wal'
    ])
    for (const file of manifest.files) {
      const copied = join(backupDirectory, 'data', file.relativePath)
      expect(sha256(copied)).toBe(file.sha256)
    }
    expect(readFileSync(join(backupDirectory, 'data', 'attachments', 'paper.pdf'), 'utf8')).toBe(
      'pdf-content'
    )
  }, 120_000)

  it('restores a backup and preserves the replacement database', () => {
    const f = fixture()
    expect(run(['-DataRoot', f.data, '-BackupRoot', f.backup, '-Apply', '-Force']).status).toBe(0)
    const recovery = readdirSync(f.backup).find((name) => name.startsWith('soma-recovery-'))!
    const backupDirectory = join(f.backup, recovery)

    const result = run(['-RestoreFrom', backupDirectory, '-Apply', '-Force'])

    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(result.stdout).toContain('Restore complete. No user file was deleted.')
    expect(readFileSync(join(f.data, 'open-science.db'), 'utf8')).toBe('db-content')
    expect(readFileSync(join(f.data, 'open-science.db-wal'), 'utf8')).toBe('wal-content')
    expect(readFileSync(join(f.data, 'attachments', 'paper.pdf'), 'utf8')).toBe('pdf-content')
    expect(readdirSync(f.data).some((name) => name.startsWith('open-science.pre-restore-'))).toBe(
      true
    )
  }, 180_000)

  it('refuses a backup directory inside the data directory', () => {
    const f = fixture()
    const result = run([
      '-DataRoot',
      f.data,
      '-BackupRoot',
      join(f.data, 'backup'),
      '-Apply',
      '-Force'
    ])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('must be outside the Soma data directory')
    expect(existsSync(join(f.data, 'open-science.db'))).toBe(true)
  }, 120_000)

  it('refuses a directory without open-science.db', () => {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'soma-database-empty-')))
    roots.push(root)
    const result = run(['-DataRoot', root, '-BackupRoot', join(root, 'backup')])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('open-science.db was not found')
  }, 120_000)
})

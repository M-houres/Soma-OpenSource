import { randomUUID } from 'node:crypto'
import { mkdir, lstat, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

// The live SQLite authority and its sidecars. A rollback journal can exist after an interrupted
// transaction, so it must move with the database instead of being stranded beside a new one.
const LIVE_DATABASE_FILES = [
  'open-science.db',
  'open-science.db-wal',
  'open-science.db-shm',
  'open-science.db-journal'
] as const

type ForeignDatabaseRecovery = {
  backupDirectory: string
  movedFiles: readonly string[]
}

const fileTimestamp = (date: Date): string => date.toISOString().replace(/[:.]/gu, '-')

const missing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

// Moves the complete live database set aside before a fresh database is created. This deliberately
// never deletes or overwrites user data: every successful move is recorded in a manifest, and a
// failure rolls the moves back so the original build can still open the untouched database.
const quarantineForeignDatabase = async (options: {
  configRoot: string
  now?: Date
  randomId?: () => string
}): Promise<ForeignDatabaseRecovery> => {
  const configRoot = resolve(options.configRoot)
  const files: { name: string; source: string; size: number }[] = []

  for (const name of LIVE_DATABASE_FILES) {
    const source = join(configRoot, name)
    if (dirname(source) !== configRoot || basename(source) !== name)
      throw new Error('The database path escaped the Soma configuration folder.')
    try {
      const stats = await lstat(source)
      if (stats.isSymbolicLink() || !stats.isFile())
        throw new Error(`The live database entry is not a regular file: ${name}`)
      files.push({ name, source, size: stats.size })
    } catch (error) {
      if (missing(error)) continue
      throw error
    }
  }

  if (!files.some((file) => file.name === 'open-science.db'))
    throw new Error('The live Soma database was not found.')

  const now = options.now ?? new Date()
  const randomId = options.randomId ?? randomUUID
  const backupDirectory = join(
    configRoot,
    `open-science.foreign-backup-${fileTimestamp(now)}-${randomId().slice(0, 8)}`
  )
  await mkdir(backupDirectory, { recursive: false, mode: 0o700 })

  const moved: { name: string; source: string; destination: string; size: number }[] = []
  try {
    for (const file of files) {
      const destination = join(backupDirectory, file.name)
      await rename(file.source, destination)
      moved.push({ ...file, destination })
    }
    await writeFile(
      join(backupDirectory, 'backup-manifest.json'),
      `${JSON.stringify(
        {
          schema: 1,
          reason: 'database_history_invalid',
          createdAt: now.toISOString(),
          sourceDirectory: configRoot,
          files: moved.map((file) => ({ name: file.name, size: file.size }))
        },
        null,
        2
      )}\n`,
      { encoding: 'utf8', mode: 0o600, flag: 'wx' }
    )
  } catch (error) {
    for (const file of moved.reverse()) {
      await rename(file.destination, file.source).catch(() => undefined)
    }
    await rm(backupDirectory, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }

  return { backupDirectory, movedFiles: moved.map((file) => file.name) }
}

export { LIVE_DATABASE_FILES, quarantineForeignDatabase }
export type { ForeignDatabaseRecovery }

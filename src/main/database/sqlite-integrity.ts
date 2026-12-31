import { DatabaseSync } from 'node:sqlite'

import type { PrismaClient } from '@prisma/client'

import { DatabaseValidationError } from './database-validation-error'
import { migrationSqlExecutor } from './migration-sql-executor'

type DatabaseIntegrityMode = 'full' | 'quick'

type DatabaseListRow = {
  name: string
  file: string
}

const integrityPragma = (mode: DatabaseIntegrityMode): string =>
  mode === 'quick' ? 'PRAGMA quick_check' : 'PRAGMA integrity_check'

const integrityColumn = (mode: DatabaseIntegrityMode): string =>
  mode === 'quick' ? 'quick_check' : 'integrity_check'

// A dedicated SQLite handle avoids Prisma protocol and transaction overhead. SQLite skips CHECK
// constraint validation in PRAGMA integrity_check when the file is opened read-only, so the handle
// opens read-write but enables query_only to prevent writes while retaining the complete check.
const verifySqliteDatabaseIntegrity = async (
  client: PrismaClient,
  options: { mode: DatabaseIntegrityMode; databasePath?: string }
): Promise<void> => {
  let databasePath = options.databasePath?.trim()
  if (!databasePath) {
    const rows = await migrationSqlExecutor.query<DatabaseListRow[]>(client, 'PRAGMA database_list')
    databasePath = rows.find((row) => row.name === 'main')?.file.trim()
  }

  const pragma = integrityPragma(options.mode)
  const column = integrityColumn(options.mode)
  if (!databasePath) {
    const rows = await migrationSqlExecutor.query<Array<Record<string, unknown>>>(client, pragma)
    if (rows.length !== 1 || rows[0]?.[column] !== 'ok') {
      throw new DatabaseValidationError(`Database baseline verification failed SQLite ${column}.`, {
        kind: 'integrity-check-failed',
        actual: rows
      })
    }
    return
  }

  const database = new DatabaseSync(databasePath, { timeout: 5_000 })
  try {
    database.exec('PRAGMA query_only = ON')
    database.exec('PRAGMA mmap_size = 1073741824')
    database.exec('PRAGMA cache_size = -131072')
    const row = database.prepare(pragma).get() as Record<string, unknown> | undefined
    if (!row || row[column] !== 'ok') {
      throw new DatabaseValidationError(`Database baseline verification failed SQLite ${column}.`, {
        kind: 'integrity-check-failed',
        actual: row ? [row] : []
      })
    }
  } finally {
    database.close()
  }
}

export { verifySqliteDatabaseIntegrity }
export type { DatabaseIntegrityMode }

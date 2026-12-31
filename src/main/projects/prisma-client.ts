import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { PrismaClient } from '@prisma/client'

import {
  classifyDatabaseFailure,
  migrateApplicationDatabase,
  type SchemaMigrationOptions
} from '../database/migration-service'

const PROJECT_DB_FILE = 'open-science.db'
// SQLite PRAGMAs used by migrations are connection-scoped. Keeping a single connection also avoids
// unnecessary SQLITE_BUSY contention for the local application database.
const PROJECT_DB_CONNECTION_LIMIT = 1
// Interactive transactions can span Windows sleep/resume or a stalled local disk. Prisma's 5s
// default has surfaced as P2028 during artifact finalization (110 versions / 18.5s), compute
// cancellation recovery and notification recovery. Keep one bounded default for all project-database
// interactive transactions instead of tuning only the latest failing caller.
const PROJECT_DB_TRANSACTION_OPTIONS = {
  maxWait: 30_000,
  timeout: 60_000
} as const
const projectDatabasePath = (configRoot: string): string =>
  join(configRoot, PROJECT_DB_FILE).replace(/\\/g, '/')

// Builds a client bound to the SQLite file under the given config root. Not a singleton, so tests can
// point separate clients at temp directories. Backslashes are normalized so the file: URL is valid on
// Windows (Prisma's SQLite connector expects forward slashes).
const createProjectDbClient = (configRoot: string): PrismaClient => {
  const dbPath = projectDatabasePath(configRoot)

  return new PrismaClient({
    datasources: {
      db: { url: `file:${dbPath}?connection_limit=${PROJECT_DB_CONNECTION_LIMIT}` }
    },
    transactionOptions: PROJECT_DB_TRANSACTION_OPTIONS
  })
}

let clientPromise: Promise<PrismaClient> | undefined

// Production singleton: ensures the storage directory exists and resolves only after schema verification.
const getProjectDbClient = (
  configRoot: string,
  migrationOptions: SchemaMigrationOptions = {}
): Promise<PrismaClient> => {
  if (!clientPromise) {
    const pending = (async () => {
      let client: PrismaClient | undefined

      try {
        await mkdir(configRoot, { recursive: true })
        client = createProjectDbClient(configRoot)
        await migrateApplicationDatabase(client, {
          ...migrationOptions,
          databasePath: projectDatabasePath(configRoot)
        })
      } catch (error) {
        await client?.$disconnect().catch(() => undefined)
        throw classifyDatabaseFailure(error, 'open')
      }

      return client
    })()

    clientPromise = pending
    pending.catch(() => {
      if (clientPromise === pending) clientPromise = undefined
    })
  }

  return clientPromise
}

// Releases the process-wide authority-store connection before operations that require an exclusive
// SQLite checkpoint. The next repository read lazily creates a fresh client.
const disconnectProjectDbClient = async (): Promise<void> => {
  const pending = clientPromise
  if (!pending) return

  clientPromise = undefined
  const client = await pending.catch(() => undefined)
  await client?.$disconnect()
}

export {
  createProjectDbClient,
  disconnectProjectDbClient,
  getProjectDbClient,
  migrateApplicationDatabase
}

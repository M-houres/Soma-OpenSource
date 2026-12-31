import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { createProjectDbClient } from '../projects/prisma-client'
import { verifySqliteDatabaseIntegrity } from './sqlite-integrity'

let storageRoot: string | undefined
let client: PrismaClient | undefined

afterEach(async () => {
  await client?.$disconnect()
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true })
})

describe('dedicated SQLite integrity verification', () => {
  it('checks a live database through a query-only SQLite handle without writing', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-sqlite-integrity-'))
    const databasePath = join(storageRoot, 'open-science.db')
    client = createProjectDbClient(storageRoot)
    await client.$queryRawUnsafe('CREATE TABLE "IntegrityProbe" ("id" INTEGER PRIMARY KEY)')

    await expect(
      verifySqliteDatabaseIntegrity(client, { mode: 'quick', databasePath })
    ).resolves.toBeUndefined()
    await expect(
      verifySqliteDatabaseIntegrity(client, { mode: 'full', databasePath })
    ).resolves.toBeUndefined()
  })

  it('blocks an invalid persisted CHECK constraint on a full integrity check', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-sqlite-integrity-check-'))
    const databasePath = join(storageRoot, 'open-science.db')
    client = createProjectDbClient(storageRoot)
    await client.$queryRawUnsafe(
      'CREATE TABLE "IntegrityProbe" ("value" INTEGER NOT NULL CHECK ("value" > 0))'
    )
    await client.$executeRawUnsafe('PRAGMA ignore_check_constraints = ON')
    try {
      await client.$executeRawUnsafe('INSERT INTO "IntegrityProbe" ("value") VALUES (-1)')
    } finally {
      await client.$executeRawUnsafe('PRAGMA ignore_check_constraints = OFF')
    }

    await expect(
      verifySqliteDatabaseIntegrity(client, { mode: 'full', databasePath })
    ).rejects.toMatchObject({
      data: {
        kind: 'integrity-check-failed'
      }
    })
  })
})

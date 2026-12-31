import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const integrity = vi.hoisted(() => ({
  verifySqliteDatabaseIntegrity: vi.fn(
    async (_client: unknown, _options: { mode: string; databasePath?: string }) => undefined
  )
}))

vi.mock('./sqlite-integrity', () => integrity)

import { createProjectDbClient } from '../projects/prisma-client'
import { migrateApplicationDatabase } from './migration-service'

let storageRoot: string | undefined
let client: PrismaClient | undefined

afterEach(async () => {
  vi.clearAllMocks()
  await client?.$disconnect()
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true })
})

describe('application database integrity mode', () => {
  it('runs full integrity through the read-only connection after migrations and on steady-state opens', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-database-integrity-mode-'))
    client = createProjectDbClient(storageRoot)

    await migrateApplicationDatabase(client, { databasePath: join(storageRoot, 'open-science.db') })
    expect(integrity.verifySqliteDatabaseIntegrity).toHaveBeenCalledTimes(1)
    expect(integrity.verifySqliteDatabaseIntegrity.mock.calls[0]?.[1]).toEqual({
      mode: 'full',
      databasePath: join(storageRoot, 'open-science.db')
    })

    integrity.verifySqliteDatabaseIntegrity.mockClear()
    await migrateApplicationDatabase(client, { databasePath: join(storageRoot, 'open-science.db') })
    expect(integrity.verifySqliteDatabaseIntegrity).toHaveBeenCalledTimes(1)
    expect(integrity.verifySqliteDatabaseIntegrity.mock.calls[0]?.[1]).toEqual({
      mode: 'full',
      databasePath: join(storageRoot, 'open-science.db')
    })
  })
})

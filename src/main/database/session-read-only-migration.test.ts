import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createDatabaseAtReleasedManifest } from '../../../test/fixtures/application-database'
import { createProjectDbClient } from '../projects/prisma-client'
import {
  MIGRATION_MANIFEST,
  migrateApplicationDatabase,
  verifyCurrentApplicationSchema
} from './migration-service'

describe('Session read-only projection migration', () => {
  let storageRoot: string | undefined
  let client: ReturnType<typeof createProjectDbClient> | undefined

  afterEach(async () => {
    await client?.$disconnect()
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true })
  })

  it('preserves existing Sessions with a writable default', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'session-read-only-migration-'))
    const databasePath = join(storageRoot, 'open-science.db')
    client = createProjectDbClient(storageRoot)
    const previousManifest = MIGRATION_MANIFEST.filter(({ id }) => id < '0052_session_read_only')
    await createDatabaseAtReleasedManifest(client, previousManifest)
    await client.$executeRawUnsafe(
      `INSERT INTO "Project" ("id", "name", "updatedAt") VALUES ('project-1', 'Project', CURRENT_TIMESTAMP)`
    )
    await client.$executeRawUnsafe(
      `INSERT INTO "Session" ("id", "number", "projectId", "title", "status", "presentedStatus", "createdAtMs", "updatedAtMs") VALUES ('session-1', 1, 'project-1', 'Session', 'idle', 'idle', 1, 1)`
    )

    await expect(migrateApplicationDatabase(client, { databasePath })).resolves.toMatchObject({
      applied: [
        '0052_session_read_only',
        '0053_slurm_job_reliability',
        '0054_literature_doi_identity'
      ],
      from: '0051_soma_default_research_project',
      to: '0054_literature_doi_identity'
    })
    await expect(
      client.$queryRawUnsafe<Array<{ id: string; readOnly: boolean }>>(
        `SELECT "id", "readOnly" FROM "Session" WHERE "id" = 'session-1'`
      )
    ).resolves.toEqual([{ id: 'session-1', readOnly: false }])
    await client.$executeRawUnsafe(`UPDATE "Session" SET "readOnly" = 1 WHERE "id" = 'session-1'`)
    await expect(
      client.$queryRawUnsafe<Array<{ readOnly: boolean }>>(
        `SELECT "readOnly" FROM "Session" WHERE "id" = 'session-1'`
      )
    ).resolves.toEqual([{ readOnly: true }])
    await expect(verifyCurrentApplicationSchema(client)).resolves.toBeUndefined()
  })
})

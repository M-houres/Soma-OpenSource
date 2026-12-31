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

describe('Soma default research Project migration', () => {
  let storageRoot: string | undefined
  let client: ReturnType<typeof createProjectDbClient> | undefined

  afterEach(async () => {
    await client?.$disconnect()
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true })
  })

  it('adds one durable pointer while preserving existing Projects', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-default-project-migration-'))
    const databasePath = join(storageRoot, 'open-science.db')
    client = createProjectDbClient(storageRoot)
    const previousManifest = MIGRATION_MANIFEST.filter(
      ({ id }) => id < '0051_soma_default_research_project'
    )
    await createDatabaseAtReleasedManifest(client, previousManifest)
    await client.$executeRawUnsafe(
      `INSERT INTO "Project" ("id", "name", "updatedAt") VALUES ('existing-project', 'Existing', CURRENT_TIMESTAMP)`
    )

    await expect(migrateApplicationDatabase(client, { databasePath })).resolves.toMatchObject({
      applied: [
        '0051_soma_default_research_project',
        '0052_session_read_only',
        '0053_slurm_job_reliability',
        '0054_literature_doi_identity'
      ],
      from: '0050_literature_translation',
      to: '0054_literature_doi_identity'
    })
    await expect(
      client.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "Project" WHERE "id" = 'existing-project'`
      )
    ).resolves.toEqual([{ id: 'existing-project' }])
    await expect(
      client.$queryRawUnsafe<Array<{ name: string }>>(
        `SELECT "name" FROM "sqlite_schema" WHERE "type" = 'index' AND "name" = 'SomaDefaultResearchProject_projectId_key'`
      )
    ).resolves.toEqual([{ name: 'SomaDefaultResearchProject_projectId_key' }])

    await client.$executeRawUnsafe(
      `INSERT INTO "SomaDefaultResearchProject" ("id", "projectId", "updatedAt") VALUES ('default', 'existing-project', CURRENT_TIMESTAMP)`
    )
    await expect(
      client.$executeRawUnsafe(
        `INSERT INTO "SomaDefaultResearchProject" ("id", "projectId", "updatedAt") VALUES ('duplicate', 'existing-project', CURRENT_TIMESTAMP)`
      )
    ).rejects.toThrow()
    await expect(verifyCurrentApplicationSchema(client)).resolves.toBeUndefined()
  })
})

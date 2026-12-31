import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { createDatabaseAtReleasedManifest } from '../../../test/fixtures/application-database'
import { createProjectDbClient } from '../projects/prisma-client'
import {
  MIGRATION_MANIFEST,
  migrateApplicationDatabase,
  verifyCurrentApplicationSchema
} from './migration-service'

const DOI_MIGRATION_ID = '0054_literature_doi_identity'

describe('DOI identity migration', () => {
  let root: string | undefined
  let client: PrismaClient | undefined

  afterEach(async () => {
    await client?.$disconnect()
    if (root) await rm(root, { recursive: true, force: true })
    client = undefined
    root = undefined
  })

  const releasedDatabase = async (): Promise<{ databasePath: string }> => {
    root = await mkdtemp(join(tmpdir(), 'soma-literature-doi-migration-'))
    client = createProjectDbClient(root)
    await createDatabaseAtReleasedManifest(
      client,
      MIGRATION_MANIFEST.filter(({ id }) => id < DOI_MIGRATION_ID)
    )
    expect(
      await client.$queryRaw`SELECT id FROM "_open_science_migrations" ORDER BY id DESC LIMIT 1`
    ).toEqual([{ id: '0053_slurm_job_reliability' }])
    return { databasePath: join(root, 'open-science.db') }
  }

  const createItem = (id: string): Promise<unknown> =>
    client!.literatureItem.create({
      data: {
        id,
        itemType: 'journalArticle',
        title: `Historical ${id}`,
        metadataRevision: 7,
        createdAt: new Date(123456789),
        updatedAt: new Date(123456789)
      }
    })

  const createIdentifier = (
    id: string,
    itemId: string,
    rawValue: string,
    normalizedValue: string,
    scheme = 'doi'
  ): Promise<unknown> =>
    client!.literatureIdentifier.create({
      data: {
        id,
        itemId,
        scheme,
        rawValue,
        normalizedValue,
        isPrimary: true,
        createdAt: new Date(123456789)
      }
    })

  it('rebuilds DOI keys from raw values without changing other identifier or item data', async () => {
    const { databasePath } = await releasedDatabase()
    const cases = [
      ['accent', '10.1234/Á', '10.1234/á', '10.1234/Á'],
      ['width', '10.1234/Ａ', '10.1234/a', '10.1234/Ａ'],
      ['ascii', '10.1234/A', 'legacy-ascii', '10.1234/a'],
      ['literal', '10.1234/A%23.;Copyright', 'legacy-literal', '10.1234/a%23.;copyright'],
      ['resolver', 'https://doi.org/10.1234/A%2523?download=1', 'legacy-resolver', '10.1234/a%23'],
      ['path', '10.1234/part/../one', 'legacy-path', '10.1234/part/../one']
    ] as const
    for (const [id, raw, oldKey] of cases) {
      await createItem(id)
      await createIdentifier(id, id, raw, oldKey)
    }
    await createIdentifier('pmid', 'accent', '１０.1234/IGNORED', 'unchanged', 'pmid')
    await client!.literatureSourceRecord.create({
      data: {
        id: 'source',
        itemId: 'accent',
        provider: 'zotero',
        externalId: 'server:accent',
        rawMetadataJson: '{"DOI":"10.1234/Á"}',
        metadataChecksum: 'seeded'
      }
    })
    const itemsBefore = await client!.literatureItem.findMany({ orderBy: { id: 'asc' } })
    const sourcesBefore = await client!.literatureSourceRecord.findMany({
      orderBy: { id: 'asc' }
    })

    await expect(migrateApplicationDatabase(client!, { databasePath })).resolves.toMatchObject({
      from: '0053_slurm_job_reliability',
      to: DOI_MIGRATION_ID,
      applied: [DOI_MIGRATION_ID]
    })

    const identifiers = await client!.literatureIdentifier.findMany({
      orderBy: { id: 'asc' }
    })
    const byId = new Map(identifiers.map((row) => [row.id, row]))
    for (const [id, raw, , expected] of cases) {
      expect(byId.get(id)).toMatchObject({ rawValue: raw, normalizedValue: expected })
    }
    expect(byId.get('pmid')).toMatchObject({
      scheme: 'pmid',
      rawValue: '１０.1234/IGNORED',
      normalizedValue: 'unchanged'
    })
    expect(await client!.literatureItem.findMany({ orderBy: { id: 'asc' } })).toEqual(itemsBefore)
    expect(await client!.literatureSourceRecord.findMany({ orderBy: { id: 'asc' } })).toEqual(
      sourcesBefore
    )
    await expect(verifyCurrentApplicationSchema(client!)).resolves.toBeUndefined()
    await expect(
      access(`${databasePath}.before-${DOI_MIGRATION_ID}.backup`)
    ).resolves.toBeUndefined()
  })

  it('updates more than one bounded row batch', async () => {
    const { databasePath } = await releasedDatabase()
    const count = 505
    await client!.literatureItem.createMany({
      data: Array.from({ length: count }, (_, index) => ({
        id: `batch-${index}`,
        itemType: 'journalArticle',
        title: `Batch ${index}`
      }))
    })
    await client!.literatureIdentifier.createMany({
      data: Array.from({ length: count }, (_, index) => ({
        id: `batch-doi-${index}`,
        itemId: `batch-${index}`,
        scheme: 'doi',
        rawValue: `10.1234/BATCH-${index}-A`,
        normalizedValue: `legacy-${index}`,
        isPrimary: true
      }))
    })

    await migrateApplicationDatabase(client!, { databasePath })

    const rows = await client!.literatureIdentifier.findMany({
      where: { id: { startsWith: 'batch-doi-' } },
      orderBy: { id: 'asc' }
    })
    expect(rows).toHaveLength(count)
    expect(rows[0]).toMatchObject({ normalizedValue: '10.1234/batch-0-a' })
    expect(rows.find(({ id }) => id === `batch-doi-${count - 1}`)).toMatchObject({
      normalizedValue: `10.1234/batch-${count - 1}-a`
    })
  })

  it('does not rewrite DOI rows whose normalized key is already correct', async () => {
    const { databasePath } = await releasedDatabase()
    await createItem('unchanged')
    await createIdentifier('unchanged', 'unchanged', '10.1234/ALREADY', '10.1234/already')
    await client!.$executeRawUnsafe(
      `CREATE TEMP TRIGGER refuse_unchanged_doi BEFORE UPDATE ON "LiteratureIdentifier"
       BEGIN SELECT RAISE(ABORT, 'unchanged DOI was rewritten'); END`
    )

    await expect(migrateApplicationDatabase(client!, { databasePath })).resolves.toMatchObject({
      applied: [DOI_MIGRATION_ID]
    })
    expect(
      await client!.literatureIdentifier.findUniqueOrThrow({ where: { id: 'unchanged' } })
    ).toMatchObject({ rawValue: '10.1234/ALREADY', normalizedValue: '10.1234/already' })
  })

  it('rejects duplicate DOI aliases atomically and retains the recovery backup', async () => {
    const { databasePath } = await releasedDatabase()
    await createItem('alias-item')
    await createIdentifier('alias-upper', 'alias-item', '10.1234/A', 'legacy-upper')
    await createIdentifier('alias-lower', 'alias-item', '10.1234/a', 'legacy-lower')

    const error = await migrateApplicationDatabase(client!, { databasePath }).catch(
      (cause: unknown) => cause
    )
    expect(error).toMatchObject({
      code: 'database_validation_failed',
      migrationId: DOI_MIGRATION_ID,
      cause: {
        data: {
          kind: 'literature-doi-identity-alias-conflict',
          table: 'LiteratureIdentifier',
          column: 'normalizedValue',
          actual: { itemId: 'alias-item' }
        }
      }
    })
    expect((error as { cause?: Error }).cause?.message).toContain(
      `open-science.db.before-${DOI_MIGRATION_ID}.backup`
    )
    expect(await client!.literatureIdentifier.findMany({ orderBy: { id: 'asc' } })).toMatchObject([
      { id: 'alias-lower', rawValue: '10.1234/a', normalizedValue: 'legacy-lower' },
      { id: 'alias-upper', rawValue: '10.1234/A', normalizedValue: 'legacy-upper' }
    ])
    expect(
      await client!.$queryRawUnsafe<Array<{ id: string }>>(
        'SELECT "id" FROM "_open_science_migrations" WHERE "id" = ?',
        DOI_MIGRATION_ID
      )
    ).toEqual([])
    await expect(
      access(`${databasePath}.before-${DOI_MIGRATION_ID}.backup`)
    ).resolves.toBeUndefined()
  })

  it('backfills on current-schema adoption when only the ledger entry is missing', async () => {
    root = await mkdtemp(join(tmpdir(), 'soma-literature-doi-adoption-'))
    client = createProjectDbClient(root)
    const databasePath = join(root, 'open-science.db')
    await migrateApplicationDatabase(client, { databasePath })
    await createItem('adopted')
    await createIdentifier('adopted', 'adopted', '10.1234/Á', '10.1234/á')
    await client.$executeRawUnsafe(
      'DELETE FROM "_open_science_migrations" WHERE "id" = ?',
      DOI_MIGRATION_ID
    )

    await expect(migrateApplicationDatabase(client, { databasePath })).resolves.toMatchObject({
      from: '0053_slurm_job_reliability',
      to: DOI_MIGRATION_ID,
      applied: [DOI_MIGRATION_ID]
    })
    expect(
      await client.literatureIdentifier.findUniqueOrThrow({ where: { id: 'adopted' } })
    ).toMatchObject({ rawValue: '10.1234/Á', normalizedValue: '10.1234/Á' })
  })
})

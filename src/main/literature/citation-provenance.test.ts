import { literatureItemInputSchema } from '@aipoch/literature-library/item'
import type { LiteratureSourceInput } from '@aipoch/literature-library/contracts'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PrismaClient } from '@prisma/client'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { migrateApplicationDatabase } from '../database/migration-service'
import { createProjectDbClient } from '../projects/prisma-client'
import { mergeCitationSourceMetadata } from './citation-provenance'
import { LiteratureCatalog } from './catalog'

describe('citation source provenance', () => {
  let schemaRoot: string
  let storageRoot: string | undefined
  let client: PrismaClient | undefined
  beforeAll(async () => {
    schemaRoot = await mkdtemp(join(tmpdir(), 'citation-provenance-schema-'))
    const schemaClient = createProjectDbClient(schemaRoot)
    try {
      await migrateApplicationDatabase(schemaClient)
    } finally {
      await schemaClient.$disconnect()
    }
  })
  afterEach(async () => {
    await client?.$disconnect()
    client = undefined
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true })
    storageRoot = undefined
  })
  afterAll(async () => {
    if (schemaRoot) await rm(schemaRoot, { recursive: true, force: true })
  })

  it('preserves distinct discovery paths without treating snapshots as a timestamped history', () => {
    const merged = mergeCitationSourceMetadata(
      'europe-pmc',
      {
        rootItemId: 'root-A',
        rootMetadataRevision: 1,
        seedPaperId: 'seed-1',
        direction: 'references'
      },
      {
        rootItemId: 'root-B',
        rootMetadataRevision: 2,
        seedPaperId: 'seed-2',
        directions: ['citations']
      }
    )
    expect(merged.citationContexts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rootItemId: 'root-A', directions: ['references'] }),
        expect.objectContaining({ rootItemId: 'root-B', directions: ['citations'] })
      ])
    )
    expect(
      mergeCitationSourceMetadata('crossref', { rootItemId: 'ignored' }, { title: 'Current' })
    ).toEqual({ title: 'Current' })
  })

  it('merges citation contexts when the same provider source is attached again', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'citation-provenance-catalog-'))
    await copyFile(join(schemaRoot, 'open-science.db'), join(storageRoot, 'open-science.db'))
    client = createProjectDbClient(storageRoot)
    const catalog = new LiteratureCatalog(async () => client!)
    const item = literatureItemInputSchema.parse({
      itemType: 'journalArticle',
      title: 'Discovered paper',
      identifiers: [{ scheme: 'doi', value: '10.1234/discovered' }]
    })
    const created = await catalog.transact({ kind: 'create-item', item })
    const source = (rootItemId: string): LiteratureSourceInput => ({
      provider: 'europe-pmc',
      externalId: 'europe-pmc:MED:123',
      rawMetadata: {
        rootItemId,
        rootMetadataRevision: 1,
        seedPaperId: 'europe-pmc:MED:100',
        direction: 'references'
      }
    })

    const first = await catalog.applyMetadata({
      itemId: created.id,
      expectedMetadataRevision: 1,
      item,
      source: source('root-A')
    })
    await catalog.applyMetadata({
      itemId: created.id,
      expectedMetadataRevision: first.metadataRevision,
      item,
      source: source('root-B')
    })

    const saved = await catalog.sources(created.id)
    expect(saved).toHaveLength(1)
    expect(saved[0]?.rawMetadata.rootItemId).toBe('root-B')
    expect(saved[0]?.rawMetadata.citationContexts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rootItemId: 'root-A', directions: ['references'] }),
        expect.objectContaining({ rootItemId: 'root-B', directions: ['references'] })
      ])
    )
  })
})

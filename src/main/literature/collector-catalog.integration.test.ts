import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { PrismaClient } from '@prisma/client'
import { literatureItemInputSchema } from '@aipoch/literature-library/item'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createProjectDbClient } from '../projects/prisma-client'
import { migrateApplicationDatabase } from '../database/migration-service'
import { ContentRepository } from '../storage/content-repository'
import { createTestPdf } from '../../../test/fixtures/literature-pdf'
import { LiteratureCatalog } from './catalog'
import { LiteratureCollector } from './collector'

const row = (
  key = 'ABCDEFGH',
  overrides: Record<string, unknown> = {},
  data: Record<string, unknown> = {}
): { key: string; data: Record<string, unknown> } => ({
  key,
  data: {
    itemType: 'journalArticle',
    title: 'Reviewed paper',
    DOI: '10.1234/review',
    date: '2024',
    publicationTitle: 'Reviewed Journal',
    creators: [{ firstName: 'Ada', lastName: 'Lovelace', creatorType: 'author' }],
    tags: [],
    collections: [],
    ...overrides,
    ...data
  }
})

const pdfRow = (parent = 'ABCDEFGH', key = 'PDFKEY01') => ({
  key,
  data: { itemType: 'attachment', parentItem: parent, contentType: 'application/pdf' }
})

describe('Zotero collector with the real literature catalog', () => {
  let schemaRoot: string
  let root: string | undefined
  let client: PrismaClient | undefined

  beforeAll(async () => {
    schemaRoot = await mkdtemp(join(tmpdir(), 'soma-zotero-schema-'))
    const schemaClient = createProjectDbClient(schemaRoot)
    try {
      await migrateApplicationDatabase(schemaClient)
    } finally {
      await schemaClient.$disconnect()
    }
  })

  afterAll(async () => {
    if (schemaRoot) await rm(schemaRoot, { recursive: true, force: true })
  })

  afterEach(async () => {
    await client?.$disconnect()
    if (root) await rm(root, { recursive: true, force: true })
    client = undefined
    root = undefined
  })

  const setup = async (
    options: {
      items?: unknown[]
      collections?: unknown[]
      fileUrls?: Record<string, string | undefined>
    } = {}
  ) => {
    root = await mkdtemp(join(tmpdir(), 'soma-zotero-catalog-'))
    await copyFile(join(schemaRoot, 'open-science.db'), join(root, 'open-science.db'))
    client = createProjectDbClient(root)
    const content = new ContentRepository({
      storageRoot: root,
      getClient: async () => client!
    })
    const catalog = new LiteratureCatalog(async () => client!, undefined, content)
    const fetch = vi.fn(async (input: Parameters<typeof globalThis.fetch>[0]) => {
      const url = String(input)
      if (url.endsWith('/file/view/url')) {
        const key = url.split('/items/')[1]?.split('/')[0] ?? ''
        const file = options.fileUrls?.[key]
        return new Response(file ? pathToFileURL(file).href : 'https://example.test/private.pdf')
      }
      const body = url.includes('/collections?')
        ? (options.collections ?? [])
        : (options.items ?? [])
      return new Response(JSON.stringify(body), {
        headers: { 'Last-Modified-Version': '1', 'Zotero-Server-ID': 'server-1' }
      })
    })
    const collector = new LiteratureCollector({
      catalog,
      content,
      fetch: fetch as unknown as typeof globalThis.fetch
    })
    return { catalog, collector, content, fetch, database: client! }
  }

  it('imports metadata, hierarchy, tags, provenance, and PDF once with idempotent retries', async () => {
    const collection = { key: 'COLLECT1', data: { name: 'Research', parentCollection: false } }
    const child = {
      key: 'CHILD001',
      data: { name: 'Child', parentCollection: 'COLLECT1' }
    }
    const item = row('ABCDEFGH', {
      collections: ['COLLECT1', 'CHILD001'],
      tags: [{ tag: 'Research' }]
    })
    const rootPath = await mkdtemp(join(tmpdir(), 'soma-zotero-pdf-'))
    const pdfPath = join(rootPath, 'paper.pdf')
    await writeFile(pdfPath, createTestPdf('zotero-integration'))
    try {
      const { collector, database } = await setup({
        items: [item, pdfRow()],
        collections: [collection, child],
        fileUrls: { PDFKEY01: pdfPath }
      })
      const preview = await collector.run({ kind: 'zotero-preview' })
      expect(preview.entries).toHaveLength(1)
      expect(preview.collectionCount).toBe(2)
      expect(preview.entries[0]).toMatchObject({
        key: 'ABCDEFGH',
        pdfCount: 1,
        identity: { status: 'new', reason: 'new' }
      })
      const receipt = await collector.run({
        kind: 'zotero-commit',
        snapshotId: preview.snapshotId!,
        keys: ['ABCDEFGH'],
        includePdfs: true
      })
      expect(receipt.savedItemIds).toHaveLength(1)
      expect(receipt.pdfCount).toBe(1)
      expect(receipt.failures).toEqual([])
      const itemId = receipt.savedItemIds[0]!

      const saved = await database.literatureItem.findUniqueOrThrow({
        where: { id: itemId },
        include: {
          creators: { include: { creator: true }, orderBy: { ordinal: 'asc' } },
          identifiers: true
        }
      })
      expect(saved).toMatchObject({
        title: 'Reviewed paper',
        issuedYear: 2024,
        containerTitle: 'Reviewed Journal'
      })
      expect(saved.creators[0]?.creator).toMatchObject({
        nameMode: 'person',
        familyName: 'Lovelace',
        givenName: 'Ada'
      })
      expect(saved.identifiers).toEqual([
        expect.objectContaining({ scheme: 'doi', normalizedValue: '10.1234/review' })
      ])

      const sources = await database.literatureSourceRecord.findMany()
      expect(sources).toHaveLength(1)
      expect(sources[0]).toMatchObject({
        itemId,
        provider: 'zotero',
        externalId: 'server-1:ABCDEFGH',
        sourceUrl: 'zotero://select/library/items/ABCDEFGH'
      })

      const collections = await database.literatureCollection.findMany({
        orderBy: { sortOrder: 'asc' }
      })
      expect(collections.map(({ name, parentId }) => ({ name, parentId }))).toEqual([
        { name: 'Research', parentId: null },
        { name: 'Child', parentId: collections.find(({ name }) => name === 'Research')!.id }
      ])
      expect(await database.literatureCollectionItem.count()).toBe(2)

      const tags = await database.tag.findMany({ where: { nameKey: 'research' } })
      expect(tags).toHaveLength(1)
      expect(await database.tagAssignment.count()).toBe(1)

      const attachments = await database.literatureAttachmentVersion.findMany()
      expect(attachments).toHaveLength(1)
      expect(attachments[0]).toMatchObject({
        filename: 'paper.pdf',
        contentType: 'application/pdf',
        pageCount: 1
      })
      expect(attachments[0]!.checksum).toMatch(/^[a-f0-9]{64}$/u)

      const retried = await collector.run({
        kind: 'zotero-commit',
        snapshotId: preview.snapshotId!,
        keys: ['ABCDEFGH'],
        includePdfs: true
      })
      expect(retried).toMatchObject({
        savedItemIds: [itemId],
        pdfCount: 1,
        failures: []
      })
      expect(await database.literatureItem.count()).toBe(1)
      expect(await database.literatureSourceRecord.count()).toBe(1)
      expect(await database.literatureCollection.count()).toBe(2)
      expect(await database.literatureCollectionItem.count()).toBe(2)
      expect(await database.tagAssignment.count()).toBe(1)
      expect(await database.literatureAttachmentVersion.count()).toBe(1)

      const repeated = await collector.run({ kind: 'zotero-preview' })
      expect(repeated.entries[0]?.identity).toMatchObject({
        status: 'reuse',
        reason: 'source'
      })
    } finally {
      await rm(rootPath, { recursive: true, force: true })
    }
  })

  it('surfaces review reasons and rejects reviewed writes after the library changes', async () => {
    const existingInput = literatureItemInputSchema.parse({
      itemType: 'journalArticle',
      title: 'Reviewed paper',
      issuedYear: 2023,
      issuedText: '2023',
      creators: [
        { nameMode: 'person', familyName: 'Lovelace', givenName: 'Ada', creatorType: 'author' }
      ],
      identifiers: [{ scheme: 'doi', value: '10.1234/review', isPrimary: true }]
    })
    const setupResult = await setup({ items: [row()] })
    const { catalog, content, database } = setupResult
    const [existingId] = (await catalog.importItems([existingInput])).itemIds
    await database.literatureSourceRecord.create({
      data: {
        itemId: existingId,
        provider: 'zotero',
        externalId: 'server-1:ABCDEFGH',
        rawMetadataJson: '{}',
        metadataChecksum: 'seeded'
      }
    })

    const titleCollector = new LiteratureCollector({
      catalog,
      content,
      fetch: vi.fn(async (input: Parameters<typeof globalThis.fetch>[0]) => {
        const body = String(input).includes('/collections?')
          ? []
          : [row('ABCDEFGH', { title: 'Changed title' })]
        return new Response(JSON.stringify(body), {
          headers: { 'Last-Modified-Version': '1', 'Zotero-Server-ID': 'server-1' }
        })
      }) as unknown as typeof globalThis.fetch
    })
    const titleReview = await titleCollector.run({ kind: 'zotero-preview' })
    expect(titleReview.entries[0]?.identity).toMatchObject({
      status: 'review',
      reason: 'title'
    })
    expect(titleReview.entries[0]?.identity.matches[0]?.title).toBe('Reviewed paper')

    const metadataCollector = new LiteratureCollector({
      catalog,
      content,
      fetch: vi.fn(async (input: Parameters<typeof globalThis.fetch>[0]) => {
        const url = String(input)
        const body = url.includes('/collections?')
          ? []
          : [
              row('ABCDEFGH', {
                title: 'Reviewed paper',
                creators: [{ firstName: 'Grace', lastName: 'Hopper', creatorType: 'author' }]
              })
            ]
        return new Response(JSON.stringify(body), {
          headers: { 'Last-Modified-Version': '1', 'Zotero-Server-ID': 'server-1' }
        })
      }) as unknown as typeof globalThis.fetch
    })
    const metadataReview = await metadataCollector.run({ kind: 'zotero-preview' })
    expect(metadataReview.entries[0]?.identity).toMatchObject({
      status: 'review',
      reason: 'metadata'
    })

    await database.literatureItem.update({
      where: { id: existingId },
      data: { deletedAt: new Date() }
    })
    const trashReview = await titleCollector.run({ kind: 'zotero-preview' })
    expect(trashReview.entries[0]?.identity).toMatchObject({
      status: 'review',
      reason: 'trash'
    })

    await database.literatureItem.update({
      where: { id: existingId },
      data: { deletedAt: null }
    })
    const stale = await metadataCollector.run({ kind: 'zotero-preview' })
    await database.literatureItem.update({
      where: { id: existingId },
      data: { metadataRevision: { increment: 1 } }
    })
    await expect(
      metadataCollector.run({
        kind: 'zotero-commit',
        snapshotId: stale.snapshotId!,
        keys: ['ABCDEFGH'],
        includePdfs: false
      })
    ).rejects.toThrow('ZOTERO_PREVIEW_CHANGED')
    expect(await database.literatureItem.count()).toBe(1)
    expect(await database.literatureCollection.count()).toBe(0)
  })

  it('fills empty fields, rejects cross-type fills, and requires separate copies on conflicts', async () => {
    const existing = literatureItemInputSchema.parse({
      itemType: 'journalArticle',
      title: 'Reviewed paper',
      identifiers: [{ scheme: 'doi', value: '10.1234/review', isPrimary: true }]
    })
    const { catalog, collector, content, database } = await setup({
      items: [row('ABCDEFGH', { abstractNote: 'Filled abstract' })]
    })
    const [existingId] = (await catalog.importItems([existing])).itemIds
    const preview = await collector.run({ kind: 'zotero-preview' })
    expect(preview.entries[0]?.identity.status).toBe('reuse')
    const revised = await collector.run({
      kind: 'zotero-revise',
      snapshotId: preview.snapshotId!,
      key: 'ABCDEFGH',
      policy: 'fill-missing'
    })
    const filled = await collector.run({
      kind: 'zotero-commit',
      snapshotId: revised.snapshotId!,
      keys: ['ABCDEFGH'],
      includePdfs: false
    })
    expect(filled.savedItemIds).toEqual([existingId])
    const afterFill = await database.literatureItem.findUniqueOrThrow({ where: { id: existingId } })
    expect(afterFill).toMatchObject({
      abstract: 'Filled abstract',
      issuedYear: 2024,
      issuedText: '2024',
      containerTitle: 'Reviewed Journal',
      metadataRevision: 2
    })

    const bookCollector = new LiteratureCollector({
      catalog,
      content,
      fetch: vi.fn(async (input: Parameters<typeof globalThis.fetch>[0]) => {
        const body = String(input).includes('/collections?')
          ? []
          : [row('BOOKKEY1', { itemType: 'book', title: 'Reviewed paper' })]
        return new Response(JSON.stringify(body), {
          headers: { 'Last-Modified-Version': '1', 'Zotero-Server-ID': 'server-1' }
        })
      }) as unknown as typeof globalThis.fetch
    })
    const bookPreview = await bookCollector.run({ kind: 'zotero-preview' })
    const bookRevised = await bookCollector.run({
      kind: 'zotero-revise',
      snapshotId: bookPreview.snapshotId!,
      key: 'BOOKKEY1',
      policy: 'fill-missing'
    })
    await expect(
      bookCollector.run({
        kind: 'zotero-commit',
        snapshotId: bookRevised.snapshotId!,
        keys: ['BOOKKEY1'],
        includePdfs: false
      })
    ).rejects.toThrow('ZOTERO_FILL_TYPE_CONFLICT')
    expect(await database.literatureItem.count()).toBe(1)

    const [sourceOwner] = (
      await catalog.importItems([
        literatureItemInputSchema.parse({
          itemType: 'book',
          title: 'Other owner',
          identifiers: [{ scheme: 'isbn', value: '9780000000001', isPrimary: true }]
        })
      ])
    ).itemIds
    await database.literatureSourceRecord.create({
      data: {
        itemId: sourceOwner,
        provider: 'zotero',
        externalId: 'server-1:CONFLICT',
        rawMetadataJson: '{}',
        metadataChecksum: 'seeded'
      }
    })
    const conflictCollector = new LiteratureCollector({
      catalog,
      content,
      fetch: vi.fn(async (input: Parameters<typeof globalThis.fetch>[0]) => {
        const body = String(input).includes('/collections?') ? [] : [row('CONFLICT')]
        return new Response(JSON.stringify(body), {
          headers: { 'Last-Modified-Version': '1', 'Zotero-Server-ID': 'server-1' }
        })
      }) as unknown as typeof globalThis.fetch
    })
    const conflictPreview = await conflictCollector.run({ kind: 'zotero-preview' })
    expect(conflictPreview.entries[0]?.identity.status).toBe('conflict')
    expect(conflictPreview.entries[0]?.identity.matches).toHaveLength(2)
    await expect(
      conflictCollector.run({
        kind: 'zotero-commit',
        snapshotId: conflictPreview.snapshotId!,
        keys: ['CONFLICT'],
        includePdfs: false
      })
    ).rejects.toThrow('ZOTERO_PREVIEW_CHANGED')
    const separated = await conflictCollector.run({
      kind: 'zotero-revise',
      snapshotId: conflictPreview.snapshotId!,
      key: 'CONFLICT',
      policy: 'separate'
    })
    const saved = await conflictCollector.run({
      kind: 'zotero-commit',
      snapshotId: separated.snapshotId!,
      keys: ['CONFLICT'],
      includePdfs: false
    })
    expect(saved.savedItemIds).toHaveLength(1)
    expect(await database.literatureItem.count()).toBe(3)
  })

  it('releases unpublished PDF bytes on cancellation and retries the committed metadata receipt', async () => {
    const pdfRoot = await mkdtemp(join(tmpdir(), 'soma-zotero-cancel-pdf-'))
    const pdfPath = join(pdfRoot, 'paper.pdf')
    await writeFile(pdfPath, createTestPdf('cancel-retry'))
    try {
      const { collector, content, database } = await setup({
        items: [row(), pdfRow()],
        fileUrls: { PDFKEY01: pdfPath }
      })
      const publish = content.withPublishedContent.bind(content)
      const controller = new AbortController()
      const reason = new Error('Zotero import cancelled')
      vi.spyOn(content, 'withPublishedContent').mockImplementationOnce((input, withContent) =>
        publish(input, async (published) => {
          controller.abort(reason)
          return withContent(published)
        })
      )
      const preview = await collector.run({ kind: 'zotero-preview' })
      const request = {
        kind: 'zotero-commit' as const,
        snapshotId: preview.snapshotId!,
        keys: ['ABCDEFGH'],
        includePdfs: true
      }
      await expect(collector.run(request, controller.signal)).rejects.toBe(reason)
      expect(await database.literatureItem.count()).toBe(1)
      expect(await database.literatureSourceRecord.count()).toBe(1)
      expect(await database.literatureAttachmentVersion.count()).toBe(0)
      expect(await database.contentBlob.count({ where: { state: 'available' } })).toBe(0)
      const retried = await collector.run(request)
      expect(retried).toMatchObject({ pdfCount: 1, failures: [] })
      expect(await database.literatureItem.count()).toBe(1)
      expect(await database.literatureAttachmentVersion.count()).toBe(1)
    } finally {
      await rm(pdfRoot, { recursive: true, force: true })
    }
  })

  it('rolls back batch writes when reviewed policies conflict within one import', async () => {
    const shared = literatureItemInputSchema.parse({
      itemType: 'journalArticle',
      title: 'Shared paper',
      identifiers: [{ scheme: 'doi', value: '10.1234/shared', isPrimary: true }]
    })
    const sourceOwner = literatureItemInputSchema.parse({
      itemType: 'book',
      title: 'Source owner',
      identifiers: [{ scheme: 'isbn', value: '9780000000002', isPrimary: true }]
    })
    const { catalog, collector, database } = await setup({
      items: [
        row('FIRST001', {
          title: 'Shared paper',
          DOI: '10.1234/shared',
          tags: [{ tag: 'NewTag' }],
          collections: ['COLLECT1']
        }),
        row('CONFLICT', { title: 'Shared paper', DOI: '10.1234/shared' })
      ],
      collections: [
        { key: 'COLLECT1', data: { name: 'Batch collection', parentCollection: false } }
      ]
    })
    await catalog.importItems([shared, sourceOwner])
    await database.literatureSourceRecord.create({
      data: {
        itemId: (
          await database.literatureItem.findFirstOrThrow({ where: { title: 'Source owner' } })
        ).id,
        provider: 'zotero',
        externalId: 'server-1:CONFLICT',
        rawMetadataJson: '{}',
        metadataChecksum: 'seeded'
      }
    })
    const preview = await collector.run({ kind: 'zotero-preview' })
    expect(preview.entries.map(({ identity }) => identity.status)).toEqual(['reuse', 'conflict'])
    await expect(
      collector.run({
        kind: 'zotero-commit',
        snapshotId: preview.snapshotId!,
        keys: ['FIRST001', 'CONFLICT'],
        includePdfs: false
      })
    ).rejects.toThrow('ZOTERO_BATCH_POLICY_CONFLICT')
    expect(await database.literatureCollection.count()).toBe(0)
    expect(await database.tag.count({ where: { nameKey: 'newtag' } })).toBe(0)
    expect(await database.literatureItem.count()).toBe(2)

    const revised = await collector.run({
      kind: 'zotero-revise',
      snapshotId: preview.snapshotId!,
      key: 'CONFLICT',
      policy: 'separate'
    })
    const committed = await collector.run({
      kind: 'zotero-commit',
      snapshotId: revised.snapshotId!,
      keys: ['FIRST001', 'CONFLICT'],
      includePdfs: false
    })
    expect(committed.savedItemIds).toHaveLength(2)
    expect(await database.literatureCollection.count()).toBe(1)
    expect(await database.tag.count({ where: { nameKey: 'newtag' } })).toBe(1)
    expect(await database.literatureItem.count()).toBe(3)
  })

  it.each([
    {
      name: 'ASCII case remains equivalent',
      localDoi: '10.1234/ABC',
      incomingDoi: '10.1234/abc',
      reuse: true
    },
    {
      name: 'accented Unicode remains distinct',
      localDoi: '10.26321/Á.GUTIÉRREZ',
      incomingDoi: '10.26321/á.gutiérrez',
      reuse: false
    },
    {
      name: 'terminal punctuation remains opaque',
      localDoi: '10.1234/term.',
      incomingDoi: '10.1234/term',
      reuse: false
    },
    {
      name: 'resolver URL decoding is equivalent',
      localDoi: '10.1002/example#one',
      incomingDoi: 'https://doi.org/10.1002/example%23one?download=1',
      reuse: true
    }
  ])('preserves opaque DOI identity across collector imports: $name', async (testCase) => {
    const local = literatureItemInputSchema.parse({
      itemType: 'journalArticle',
      title: 'Reviewed paper',
      identifiers: [{ scheme: 'doi', value: testCase.localDoi, isPrimary: true }]
    })
    const { catalog, collector, database } = await setup({
      items: [row('ABCDEFGH', { DOI: testCase.incomingDoi })]
    })
    const [originalId] = (await catalog.importItems([local])).itemIds
    const preview = await collector.run({ kind: 'zotero-preview' })
    expect(preview.entries[0]?.identity.status).toBe(testCase.reuse ? 'reuse' : 'new')
    const committed = await collector.run({
      kind: 'zotero-commit',
      snapshotId: preview.snapshotId!,
      keys: ['ABCDEFGH'],
      includePdfs: false
    })
    if (testCase.reuse) {
      expect(committed.savedItemIds).toEqual([originalId])
      expect(await database.literatureItem.count()).toBe(1)
    } else {
      expect(committed.savedItemIds[0]).not.toBe(originalId)
      expect(await database.literatureItem.count()).toBe(2)
    }
    expect(
      (await catalog.get(originalId))?.item.identifiers.find(({ scheme }) => scheme === 'doi')
        ?.value
    ).toBe(testCase.localDoi)
  })

  it('rejects colliding collection paths before writing any records', async () => {
    const { collector, database } = await setup({
      items: [
        row('ABCDEFGH', { collections: ['COLLECT1'] }),
        row('OTHERKEY', { DOI: '10.1234/other', collections: ['COLLECT2'] })
      ],
      collections: [
        { key: 'COLLECT1', data: { name: 'Research', parentCollection: false } },
        { key: 'COLLECT2', data: { name: 'rEsEaRcH', parentCollection: false } }
      ]
    })
    await expect(collector.run({ kind: 'zotero-preview' })).rejects.toThrow(
      'ZOTERO_COLLECTION_CONFLICT'
    )
    expect(await database.literatureItem.count()).toBe(0)
    expect(await database.literatureCollection.count()).toBe(0)
  })
})

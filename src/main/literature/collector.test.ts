import { describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { LiteratureCollector } from './collector'
import type { CollectedReferenceInspection } from './catalog'
import type { CollectedReference } from '../../shared/literature-collector'
import { createTestPdf } from '../../../test/fixtures/literature-pdf'

vi.mock('../uploads/attachment-media', () => ({
  inspectPdfPageCount: vi.fn().mockResolvedValue(1),
  MAX_AUTO_EXTRACT_PDF_BYTES: 50 * 1024 * 1024
}))

const record = {
  key: 'ABCDEFGH',
  data: {
    itemType: 'journalArticle',
    title: 'A reference',
    DOI: '10.1234/example',
    tags: [{ tag: 'Research' }],
    collections: ['COLLECT1'],
    creators: [{ firstName: 'Ada', lastName: 'Lovelace', creatorType: 'author' }]
  }
}
const collection = { key: 'COLLECT1', data: { name: 'Research', parentCollection: false } }
const pdf = {
  key: 'PDFKEY01',
  data: { itemType: 'attachment', parentItem: 'ABCDEFGH', contentType: 'application/pdf' }
}

function fixture(
  options: {
    items?: unknown[]
    collections?: unknown[]
    fileUrl?: () => string
    version?: (request: number) => string
    now?: () => number
  } = {}
) {
  const catalog = {
    inspectCollectedReferences: vi.fn(
      async (references: readonly CollectedReference[]): Promise<CollectedReferenceInspection[]> =>
        references.map((reference) => ({
          status: 'new',
          reason: 'new',
          reviewedTargets: [],
          identifiers: reference.item.identifiers,
          matches: []
        }))
    ),
    collectReferences: vi.fn().mockResolvedValue({ itemIds: ['item-1'], metadataRevisions: [1] }),
    attachContent: vi
      .fn()
      .mockResolvedValue({ attachmentId: 'attachment-1', versionId: 'version-1' })
  }
  const content = {
    withPublishedContent: vi.fn(async (input: { sourcePath: string }, withContent) => {
      const info = await stat(input.sourcePath)
      return withContent({
        id: 'blob-1',
        path: input.sourcePath,
        sizeBytes: BigInt(info.size),
        checksum: 'a'.repeat(64)
      })
    }),
    sweep: vi.fn().mockResolvedValue({ removedIds: [], retainedIds: [], failedIds: [] }),
    verify: vi.fn().mockResolvedValue({ state: 'available' })
  }
  let requests = 0
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
    requests += 1
    if (url.endsWith('/file/view/url')) {
      return new Response(options.fileUrl?.() ?? 'https://example.test/private.pdf')
    }
    if (url.includes('status=403')) return new Response('', { status: 403 })
    const entries = url.includes('/collections?')
      ? (options.collections ?? [collection])
      : (options.items ?? [record, pdf])
    return new Response(JSON.stringify(entries), {
      headers: {
        'Last-Modified-Version': options.version?.(requests) ?? '1',
        'Zotero-Server-ID': 'server-1'
      }
    })
  })
  const collector = new LiteratureCollector({
    catalog,
    content,
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: options.now
  })
  return { collector, catalog, content, fetch }
}

describe('LiteratureCollector', () => {
  it('discovers named collection paths without inspecting references or creating a snapshot', async () => {
    const f = fixture({
      collections: [
        collection,
        { key: 'CHILD001', data: { name: 'Nested', parentCollection: 'COLLECT1' } }
      ]
    })
    const result = await f.collector.run({ kind: 'zotero-collections' })
    expect(result.collections).toEqual([
      { key: 'COLLECT1', path: ['Research'] },
      { key: 'CHILD001', path: ['Research', 'Nested'] }
    ])
    expect(result.snapshotId).toBeUndefined()
    expect(f.catalog.inspectCollectedReferences).not.toHaveBeenCalled()
    await expect(
      f.collector.run({ kind: 'zotero-preview', collectionKey: 'REMOVED1' })
    ).rejects.toThrow('ZOTERO_PREVIEW_CHANGED')
  })

  it('includes descendant references and PDFs once without reading unrelated collections', async () => {
    const f = fixture({ collections: [] })
    const child = { key: 'CHILD001', data: { name: 'Child', parentCollection: 'COLLECT1' } }
    const other = { key: 'OTHER001', data: { name: 'Other', parentCollection: false } }
    const nested = {
      ...record,
      key: 'NESTED01',
      data: { ...record.data, collections: ['CHILD001'] }
    }
    f.fetch.mockImplementation(async (url) => {
      const path = new URL(url).pathname
      const items = path.endsWith('/collections')
        ? [collection, child, other]
        : path.endsWith('/COLLECT1/items')
          ? [record]
          : path.endsWith('/CHILD001/items')
            ? [record, nested, pdf]
            : []
      return new Response(JSON.stringify(items), {
        headers: { 'Last-Modified-Version': '1', 'Zotero-Server-ID': 'server-1' }
      })
    })
    const preview = await f.collector.run({ kind: 'zotero-preview', collectionKey: 'COLLECT1' })
    expect(preview.entries.map(({ key, pdfCount }) => ({ key, pdfCount }))).toEqual([
      { key: 'ABCDEFGH', pdfCount: 1 },
      { key: 'NESTED01', pdfCount: 0 }
    ])
    expect(preview.collectionCount).toBe(2)
    expect(f.fetch.mock.calls.some(([url]) => url.includes('/OTHER001/items'))).toBe(false)
    await f.collector.run({
      kind: 'zotero-commit',
      snapshotId: preview.snapshotId!,
      keys: ['NESTED01'],
      includePdfs: false
    })
    expect(f.catalog.collectReferences.mock.calls[0][0][0].collectionPaths).toEqual([
      ['Research', 'Child']
    ])
  })

  it('skips over-limit tags and preserves failures across revisions', async () => {
    const f = fixture({
      items: [
        { ...record, key: 'BADTAG01', data: { ...record.data, tags: [{ tag: 'x'.repeat(65) }] } },
        record
      ]
    })
    const preview = await f.collector.run({ kind: 'zotero-preview' })
    expect(preview.failures).toEqual([{ key: 'BADTAG01', message: 'ZOTERO_TAG_LIMIT' }])
    expect(preview.entries.map(({ key }) => key)).toEqual(['ABCDEFGH'])
    const revised = await f.collector.run({
      kind: 'zotero-revise',
      snapshotId: preview.snapshotId!,
      key: 'ABCDEFGH',
      policy: 'reuse'
    })
    expect(revised.failures).toEqual(preview.failures)
  })

  it('rejects inconsistent snapshots, legacy headers, and disabled local APIs', async () => {
    const changed = fixture({ version: (request) => (request > 1 ? '2' : '1') })
    await expect(changed.collector.run({ kind: 'zotero-preview' })).rejects.toThrow(
      'Zotero library changed while reading. Preview again.'
    )
    const legacy = fixture()
    legacy.fetch.mockResolvedValueOnce(
      new Response(JSON.stringify([collection]), {
        headers: { 'Last-Modified-Version': '1' }
      })
    )
    await expect(legacy.collector.run({ kind: 'zotero-preview' })).rejects.toThrow(
      'Consistent import requires Zotero 10 or later'
    )
    const disabled = fixture()
    disabled.fetch.mockResolvedValueOnce(new Response('', { status: 403 }))
    await expect(disabled.collector.run({ kind: 'zotero-collections' })).rejects.toThrow(
      'ZOTERO_LOCAL_API_DISABLED'
    )
  })

  it('maps Zotero-specific metadata into the shared citation model', async () => {
    const f = fixture({
      items: [
        {
          key: 'THESIS01',
          data: {
            itemType: 'thesis',
            title: 'Thesis',
            date: 'circa 1650',
            university: 'University Press',
            place: 'Paris',
            creators: [{ name: 'Research Group', creatorType: 'author' }]
          }
        },
        {
          key: 'REPORT01',
          data: {
            itemType: 'report',
            title: 'Report',
            date: '2024-05-01',
            institution: 'Institute',
            accessDate: '2024-06-01'
          }
        },
        {
          key: 'PATENT01',
          data: {
            itemType: 'patent',
            title: 'Patent',
            issueDate: '2023',
            creators: [{ firstName: 'Ada', lastName: 'Lovelace', creatorType: 'inventor' }]
          }
        },
        {
          key: 'STAND001',
          data: {
            itemType: 'attachment',
            contentType: 'application/pdf',
            filename: 'standalone.pdf'
          }
        }
      ]
    })
    const preview = await f.collector.run({ kind: 'zotero-preview' })
    const thesis = preview.entries[0]!
    expect(thesis.item).toMatchObject({
      itemType: 'thesis',
      issuedYear: 1650,
      typeFields: { publisher: 'University Press', publisherPlace: 'Paris' },
      creators: [{ nameMode: 'organization', literalName: 'Research Group', creatorType: 'author' }]
    })
    expect(preview.entries[1]!.item).toMatchObject({
      itemType: 'report',
      typeFields: { publisher: 'Institute' },
      accessedAt: Date.parse('2024-06-01')
    })
    expect(preview.entries[2]!.item).toMatchObject({
      itemType: 'patent',
      issuedText: '2023',
      creators: [{ nameMode: 'person', creatorType: 'author' }]
    })
    expect(preview.entries[3]).toMatchObject({
      key: 'STAND001',
      pdfCount: 1,
      item: { itemType: 'document', title: 'standalone.pdf' }
    })
  })

  it('propagates caller cancellation without inspecting or writing', async () => {
    const f = fixture()
    const controller = new AbortController()
    const reason = new Error('Caller stopped Zotero import')
    let entered!: () => void
    const started = new Promise<void>((resolve) => {
      entered = resolve
    })
    f.fetch.mockImplementationOnce(async (_url, init) => {
      entered()
      await new Promise<void>((_resolve, reject) =>
        init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason), { once: true })
      )
      throw new Error('Unexpected response')
    })
    const pending = f.collector.run({ kind: 'zotero-preview' }, controller.signal)
    const rejected = expect(pending).rejects.toBe(reason)
    await started
    controller.abort(reason)
    await rejected
    expect(f.catalog.inspectCollectedReferences).not.toHaveBeenCalled()
  })

  it('keeps metadata when a PDF path is unsafe and retries just the PDF', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-zotero-pdf-'))
    try {
      const path = join(root, 'paper.pdf')
      await writeFile(path, createTestPdf('zotero'))
      let fileUrl = 'https://example.test/private.pdf'
      const f = fixture({ fileUrl: () => fileUrl })
      const preview = await f.collector.run({ kind: 'zotero-preview' })
      const first = await f.collector.run({
        kind: 'zotero-commit',
        snapshotId: preview.snapshotId!,
        keys: ['ABCDEFGH'],
        includePdfs: true
      })
      expect(first.savedItemIds).toEqual(['item-1'])
      expect(first.pdfCount).toBe(0)
      expect(first.failures).toEqual([
        { key: 'PDFKEY01', message: 'Zotero PDF must be a local file.' }
      ])
      expect(f.catalog.collectReferences).toHaveBeenCalledTimes(1)
      fileUrl = pathToFileURL(path).href
      const retried = await f.collector.run({
        kind: 'zotero-commit',
        snapshotId: preview.snapshotId!,
        keys: ['ABCDEFGH'],
        includePdfs: true
      })
      expect(retried.pdfCount).toBe(1)
      expect(retried.failures).toEqual([])
      expect(f.catalog.collectReferences).toHaveBeenCalledTimes(1)
      expect(f.catalog.attachContent).toHaveBeenCalledTimes(1)
      expect(f.catalog.attachContent.mock.calls[0][0]).toMatchObject({
        itemId: 'item-1',
        filename: 'paper.pdf',
        contentType: 'application/pdf',
        expectedMetadataRevision: 1
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('rejects unknown keys, requires review for policies, and expires snapshots', async () => {
    let now = 100
    const f = fixture({ now: () => now })
    const preview = await f.collector.run({ kind: 'zotero-preview' })
    await expect(
      f.collector.run({
        kind: 'zotero-commit',
        snapshotId: preview.snapshotId!,
        keys: ['UNKNOWN1'],
        includePdfs: false
      })
    ).rejects.toThrow('Zotero selection is invalid.')
    const revised = await f.collector.run({
      kind: 'zotero-revise',
      snapshotId: preview.snapshotId!,
      key: 'ABCDEFGH',
      policy: 'fill-missing'
    })
    await f.collector.run({
      kind: 'zotero-commit',
      snapshotId: revised.snapshotId!,
      keys: ['ABCDEFGH'],
      includePdfs: false
    })
    expect(f.catalog.collectReferences.mock.calls[0][3]).toEqual(['fill-missing'])
    now += 11 * 60_000
    await expect(
      f.collector.run({
        kind: 'zotero-commit',
        snapshotId: revised.snapshotId!,
        keys: ['ABCDEFGH'],
        includePdfs: false
      })
    ).rejects.toThrow('Zotero preview expired')
  })
})

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ConnectorCallContext } from './service'
import {
  createResearchBrowserToolHandlers,
  type ResearchBrowserDownloadReceipt,
  type ResearchBrowserPage
} from './research-browser'

const contexts = {
  first: { sessionId: 'session-a', projectId: 'project-a', origin: 'agent' } as ConnectorCallContext,
  second: { sessionId: 'session-b', projectId: 'project-b', origin: 'agent' } as ConnectorCallContext
}

const makePage = (label: string) => {
  const loaded: string[] = []
  const page: ResearchBrowserPage = {
    load: vi.fn(async (url: string) => {
      loaded.push(url)
    }),
    evaluate: (async <T>(script: string, _signal?: AbortSignal): Promise<T> => {
      if (script.includes('textTotalChars')) {
        return {
          url: loaded.at(-1),
          title: `${label} page`,
          text: 'untrusted page text',
          textTotalChars: 19,
          textTruncated: false,
          headings: ['Heading'],
          elements: [
            {
              ref: 'e1',
              tag: 'a',
              role: '',
              label: 'Data',
              name: '',
              type: '',
              value: '',
              href: 'https://www.cdc.gov/data.xpt'
            }
          ],
          links: [{ text: 'Data', href: 'https://www.cdc.gov/data.xpt' }],
          tables: [{ index: 0, caption: '', rows: 2, columns: 2 }]
        } as T
      }
      if (script.includes('tableCount')) {
        return {
          url: loaded.at(-1),
          title: `${label} page`,
          tableIndex: 0,
          tableCount: 1,
          rowCount: 2,
          columnCount: 2,
          rows: [
            ['id', 'value'],
            ['1', '2']
          ]
        } as T
      }
      if (script.includes('totalChars')) {
        return { url: loaded.at(-1), title: `${label} page`, totalChars: 100, text: 'slice' } as T
      }
      if (script.includes('selectorMatched')) return { selectorMatched: true } as T
      if (script.includes('action')) return { ok: true, action: 'click', url: loaded.at(-1) } as T
      return { url: loaded.at(-1), title: `${label} page` } as T
    }) as ResearchBrowserPage['evaluate'],
    capturePng: vi.fn(async () => Buffer.from('png')),
    download: vi.fn(
      async (): Promise<ResearchBrowserDownloadReceipt> => ({
        sourceUrl: 'https://www.cdc.gov/data.xpt',
        filename: 'data.xpt',
        savedPath: 'C:/tmp/data.xpt',
        sizeBytes: 3,
        sha256: 'abc123'
      })
    ),
    close: vi.fn(async () => undefined)
  }
  return { page, loaded }
}

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Research Browser connector handlers', () => {
  it('lists only the three reviewed pilot sources', async () => {
    const handlers = createResearchBrowserToolHandlers()
    const result = (await handlers['research-browser/list_sources']({}, contexts.first)) as {
      sources: Array<{ id: string }>
      contentTrust: string
    }
    expect(result.sources.map((source) => source.id)).toEqual([
      'SOMA-DB-0001',
      'SOMA-DB-0059',
      'SOMA-DB-0063'
    ])
    expect(result.contentTrust).toBe('untrusted-remote-content')
  })

  it('opens the exact source and returns untrusted snapshots and tables', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-browser-test-'))
    roots.push(root)
    const fake = makePage('NHANES')
    const createPage = vi.fn(async () => fake.page)
    const handlers = createResearchBrowserToolHandlers({
      createPage,
      captureRoot: root,
      idleMs: 60_000,
      now: () => new Date('2026-10-25T00:00:00.000Z')
    })

    const opened = (await handlers['research-browser/open_source'](
      { sourceId: 'SOMA-DB-0001' },
      contexts.first
    )) as { url: string; contentTrust: string }
    expect(opened.url).toBe('https://www.cdc.gov/nchs/nhanes/')
    expect(opened.contentTrust).toBe('untrusted-remote-content')
    expect(fake.loaded).toEqual(['https://www.cdc.gov/nchs/nhanes/'])

    const snapshot = (await handlers['research-browser/snapshot_page'](
      { sourceId: 'SOMA-DB-0001' },
      contexts.first
    )) as { elements: Array<{ href?: string }>; text: string }
    expect(snapshot.elements).toHaveLength(1)
    expect(snapshot.elements[0].href).toBe('https://www.cdc.gov/data.xpt')
    expect(snapshot.text).toBe('untrusted page text')

    const table = (await handlers['research-browser/read_table'](
      { sourceId: 'SOMA-DB-0001', tableIndex: 0 },
      contexts.first
    )) as { rows: string[][]; tableCount: number }
    expect(table.tableCount).toBe(1)
    expect(table.rows[1]).toEqual(['1', '2'])

    await handlers['research-browser/close']({}, contexts.first)
    expect(fake.page.close).toHaveBeenCalledOnce()
  })

  it('rejects a source that was not opened and isolates conversation sessions', async () => {
    const pages = [makePage('first'), makePage('second')]
    let index = 0
    const createPage = vi.fn(async () => pages[index++].page)
    const handlers = createResearchBrowserToolHandlers({ createPage, idleMs: 60_000 })

    await expect(
      handlers['research-browser/snapshot_page']({ sourceId: 'SOMA-DB-0059' }, contexts.first)
    ).rejects.toThrow(/Open WHO ICTRP/u)

    await handlers['research-browser/open_source']({ sourceId: 'SOMA-DB-0001' }, contexts.first)
    await handlers['research-browser/open_source']({ sourceId: 'SOMA-DB-0063' }, contexts.second)
    expect(createPage).toHaveBeenCalledTimes(2)
    expect(createPage).toHaveBeenNthCalledWith(1, 'session-a')
    expect(createPage).toHaveBeenNthCalledWith(2, 'session-b')
  })

  it('rejects unknown interactions and returns a real download receipt', async () => {
    const fake = makePage('NHANES')
    const handlers = createResearchBrowserToolHandlers({
      createPage: async () => fake.page,
      idleMs: 60_000
    })
    await handlers['research-browser/open_source']({ sourceId: 'SOMA-DB-0001' }, contexts.first)
    await expect(
      handlers['research-browser/interact'](
        { sourceId: 'SOMA-DB-0001', action: 'upload', ref: 'e1' },
        contexts.first
      )
    ).rejects.toThrow(/Unsupported/u)

    const submitted = (await handlers['research-browser/interact'](
      { sourceId: 'SOMA-DB-0001', action: 'submit', ref: 'e1' },
      contexts.first
    )) as { action: string; ref: string; contentTrust: string }
    expect(submitted.action).toBe('submit')
    expect(submitted.ref).toBe('e1')
    expect(submitted.contentTrust).toBe('untrusted-remote-content')

    const result = (await handlers['research-browser/download'](
      { sourceId: 'SOMA-DB-0001', ref: 'e1' },
      contexts.first
    )) as ResearchBrowserDownloadReceipt & { contentTrust: string }
    expect(result.sha256).toBe('abc123')
    expect(result.contentTrust).toBe('untrusted-remote-content')
  })
})

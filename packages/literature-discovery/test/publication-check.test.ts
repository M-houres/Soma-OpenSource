import { describe, expect, it, vi } from 'vitest'
import { bibliographicRecordSchema } from '@aipoch/literature-citations/contracts'
import { LiteraturePublicationChecker } from '../src/publication-check.js'
import {
  literaturePublicationCheckRequestSchema,
  literaturePublicationCheckSnapshotSchema,
  type LiteraturePublicationCheckSnapshot
} from '../src/publication-check-contracts.js'
import type { DiscoveryReference } from '../src/contracts.js'

const DOI = '10.1021/am300292v'
const request = { mode: 'check' as const, itemId: 'item', expectedMetadataRevision: 1 }
const retraction = {
  DOI: '10.1021/acsami.9b11759',
  type: 'retraction',
  source: 'retraction-watch',
  updated: { 'date-parts': [[2019, 7, 26]] }
}
const wire = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  status: 'ok',
  'message-type': 'work',
  message: { DOI, ...extra }
})
const previous = (): LiteraturePublicationCheckSnapshot => ({
  doi: DOI,
  checkedAt: 100,
  notices: [{ doi: retraction.DOI, type: 'retraction', source: 'retraction-watch' }]
})

function fixture(initial?: LiteraturePublicationCheckSnapshot) {
  let item: DiscoveryReference | undefined = {
    id: 'item',
    metadataRevision: 1,
    attachments: [],
    item: bibliographicRecordSchema.parse({
      itemType: 'journalArticle',
      title: 'Fixture paper',
      identifiers: [{ scheme: 'doi', isPrimary: false, value: DOI }]
    })
  }
  let saved = initial
  const sources = vi.fn(async () =>
    saved ? [{ provider: 'crossref-publication-check', rawMetadata: saved }] : []
  )
  const savePublicationCheck = vi.fn(
    async (input: { snapshot: LiteraturePublicationCheckSnapshot }) => {
      saved = JSON.parse(JSON.stringify(input.snapshot))
    }
  )
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(wire()))
  const catalog = { get: vi.fn(async () => item), sources, savePublicationCheck }
  const checker = new LiteraturePublicationChecker({ catalog, fetch })
  return {
    checker,
    fetch,
    catalog,
    change: (next: DiscoveryReference | undefined) => {
      item = next
    },
    item: () => item!,
    saved: () => saved
  }
}

describe('publication check', () => {
  it('loads saved results without network requests or writes', async () => {
    const f = fixture(previous())
    await expect(f.checker.run({ ...request, mode: 'get' })).resolves.toEqual({
      itemId: 'item',
      metadataRevision: 1,
      snapshot: previous()
    })
    expect(f.fetch).not.toHaveBeenCalled()
    expect(f.catalog.savePublicationCheck).not.toHaveBeenCalled()
  })

  it('queries only the exact normalized DOI and reads updated-by on the original paper', async () => {
    const f = fixture()
    f.change({
      ...f.item(),
      item: {
        ...f.item().item,
        identifiers: [
          { scheme: 'doi', isPrimary: false, value: `https://doi.org/${DOI.toUpperCase()}` }
        ]
      }
    })
    f.fetch.mockResolvedValueOnce(Response.json(wire({ 'updated-by': [retraction] })))
    const result = await f.checker.run(request)
    expect(f.fetch).toHaveBeenCalledWith(
      `https://api.crossref.org/works/${encodeURIComponent(DOI)}`,
      expect.objectContaining({
        redirect: 'error',
        credentials: 'omit',
        signal: expect.any(AbortSignal)
      })
    )
    expect(result.issue).toBeUndefined()
    expect(result.snapshot?.notices).toEqual([
      {
        doi: retraction.DOI,
        type: 'retraction',
        source: 'retraction-watch',
        date: '2019-07-26'
      }
    ])
    expect(f.catalog.savePublicationCheck).toHaveBeenCalledWith(
      { itemId: 'item', expectedMetadataRevision: 1, snapshot: result.snapshot },
      expect.any(AbortSignal)
    )
  })

  it('does not treat update-to targets as notices about the current work', async () => {
    const f = fixture()
    f.fetch.mockResolvedValueOnce(Response.json(wire({ 'update-to': [retraction], relation: {} })))
    expect((await f.checker.run(request)).snapshot?.notices).toEqual([])
  })

  it('rejects missing, invalid or ambiguous DOI identities without networking', async () => {
    for (const identifiers of [
      [],
      [{ scheme: 'doi' as const, isPrimary: false, value: 'not-a-doi' }],
      [
        { scheme: 'doi' as const, isPrimary: false, value: DOI },
        { scheme: 'doi' as const, isPrimary: false, value: '10.1234/other' }
      ]
    ]) {
      const f = fixture()
      f.change({
        ...f.item(),
        item: { ...f.item().item, identifiers }
      })
      expect((await f.checker.run(request)).issue).toBe('doi-required')
      expect(f.fetch).not.toHaveBeenCalled()
    }
  })

  it.each([404, 429, 503])('preserves the saved result on HTTP %i', async (status) => {
    const f = fixture(previous())
    f.fetch.mockResolvedValueOnce(new Response('', { status }))
    const result = await f.checker.run(request)
    expect(result.snapshot).toEqual(previous())
    expect(result.issue).toBe(
      status === 404 ? 'not-found' : status === 429 ? 'rate-limited' : 'unavailable'
    )
    expect(f.catalog.savePublicationCheck).not.toHaveBeenCalled()
  })

  it('rejects malformed or mismatched responses without replacing saved results', async () => {
    for (const body of [
      { message: { DOI: '10.1234/wrong' } },
      wire({ DOI: '10.1234/wrong' }),
      wire({ 'updated-by': [{ ...retraction, DOI: 'javascript:alert(1)' }] }),
      wire({ 'updated-by': [{ ...retraction, source: 'unrecognized-source' }] })
    ]) {
      const f = fixture(previous())
      f.fetch.mockResolvedValueOnce(Response.json(body))
      expect((await f.checker.run(request)).issue).toBe('response-invalid')
      expect(f.catalog.savePublicationCheck).not.toHaveBeenCalled()
    }
  })

  it('bounds the streamed response and rejects oversized valid JSON', async () => {
    const f = fixture(previous())
    const cancel = vi.fn()
    f.fetch.mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1))
          },
          cancel
        })
      )
    )
    expect((await f.checker.run(request)).issue).toBe('response-invalid')
    expect(cancel).toHaveBeenCalledTimes(1)
    f.fetch.mockResolvedValueOnce(Response.json(wire({ title: ['x'.repeat(2 * 1024 * 1024)] })))
    expect((await f.checker.run(request)).issue).toBe('response-invalid')
  })

  it('rejects stale, removed and merged identities before networking', async () => {
    for (const variant of ['stale', 'removed', 'merged'] as const) {
      const f = fixture()
      f.change(
        variant === 'removed'
          ? undefined
          : {
              ...f.item(),
              ...(variant === 'stale' ? { metadataRevision: 2 } : { id: 'merge-target' })
            }
      )
      expect((await f.checker.run(request)).issue).toBe(
        variant === 'stale' ? 'reference-changed' : 'reference-unavailable'
      )
      expect(f.fetch).not.toHaveBeenCalled()
    }
  })

  it('does not save a cancelled response even if fetch resolves after cancellation', async () => {
    const f = fixture(previous())
    const abort = new AbortController()
    f.fetch.mockImplementationOnce(async () => {
      abort.abort()
      return Response.json(wire())
    })
    expect((await f.checker.run(request, abort.signal)).issue).toBe('unavailable')
    expect(f.catalog.savePublicationCheck).not.toHaveBeenCalled()
  })

  it('prevents duplicate checks and releases the lock after failure', async () => {
    const f = fixture()
    let reject!: (reason: Error) => void
    f.fetch.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail
        })
    )
    const first = f.checker.run(request)
    await vi.waitFor(() => expect(f.fetch).toHaveBeenCalledTimes(1))
    expect((await f.checker.run(request)).issue).toBe('unavailable')
    reject(new Error('network unavailable'))
    expect((await first).issue).toBe('unavailable')
    expect((await f.checker.run(request)).issue).toBeUndefined()
    expect(f.fetch).toHaveBeenCalledTimes(2)
  })

  it('validates transport and persisted snapshots without accepting a safety verdict', () => {
    expect(
      literaturePublicationCheckRequestSchema.safeParse({ ...request, doi: DOI }).success
    ).toBe(false)
    expect(
      literaturePublicationCheckSnapshotSchema.safeParse({ ...previous(), status: 'safe' }).success
    ).toBe(false)
  })
})

// @vitest-environment jsdom
import { bibliographicRecordSchema } from '@aipoch/literature-citations/contracts'
import { literatureItemInputSchema } from '@aipoch/literature-library/item'
import type { LiteratureItemView } from '@aipoch/literature-library/contracts'
import type {
  LiteratureRelatedRequest,
  LiteratureRelatedResult
} from '@aipoch/literature-discovery/contracts'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiteratureRelatedDiscovery } from './LiteratureRelatedDiscovery'

const REQUEST_ID = '00000000-0000-4000-8000-000000000001'
const RESOLUTION_TOKEN = '00000000-0000-4000-8000-000000000002'
const item: LiteratureItemView = {
  id: 'paper',
  metadataRevision: 2,
  createdAt: 1,
  updatedAt: 1,
  attachments: [],
  collectionIds: [],
  projectIds: [],
  item: literatureItemInputSchema.parse({
    itemType: 'journalArticle',
    title: 'Starting paper',
    identifiers: [{ scheme: 'doi', value: '10.1234/start' }]
  })
}
const relatedItem = bibliographicRecordSchema.parse({
  itemType: 'journalArticle',
  title: 'Related paper',
  issuedYear: 2024,
  containerTitle: 'Journal of Tests',
  identifiers: [{ scheme: 'doi', value: '10.1234/related' }],
  url: 'https://example.test/related'
})
const record = {
  paperId: 'europe-pmc:MED:123',
  retrievedAt: 100,
  item: relatedItem
}
const result = (extra: Partial<LiteratureRelatedResult> = {}): LiteratureRelatedResult => ({
  itemId: 'paper',
  metadataRevision: 2,
  direction: 'references',
  state: 'ready',
  provider: 'europe-pmc',
  resolutionToken: RESOLUTION_TOKEN,
  seed: {
    paperId: 'europe-pmc:MED:999',
    retrievedAt: 100,
    item: item.item
  },
  records: [record],
  retrievedAt: 100,
  ...extra
})

const related = vi.fn<(request: LiteratureRelatedRequest) => Promise<LiteratureRelatedResult>>()
const cancelRelated = vi.fn(async () => undefined)
const transact = vi.fn(async () => ({
  kind: 'candidate' as const,
  id: 'candidate-1',
  state: 'pending' as const
}))

beforeEach(() => {
  related.mockReset().mockResolvedValue(result())
  cancelRelated.mockReset().mockResolvedValue(undefined)
  transact.mockReset().mockResolvedValue({
    kind: 'candidate',
    id: 'candidate-1',
    state: 'pending'
  })
  vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(REQUEST_ID)
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { literature: { related, cancelRelated, transact } }
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('LiteratureRelatedDiscovery', () => {
  it('waits for an explicit request before opening the citation graph', async () => {
    render(<LiteratureRelatedDiscovery item={item} />)
    expect(screen.getByText('Citation discovery')).toBeTruthy()
    expect(related).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Find references' }))
    await screen.findByText('Related paper')
    expect(related).toHaveBeenCalledWith({
      requestId: REQUEST_ID,
      itemId: 'paper',
      expectedMetadataRevision: 2,
      direction: 'references',
      offset: 0
    })
    expect(screen.getByText('Europe PMC')).toBeTruthy()
  })

  it('stages a discovered paper in the Library Inbox with citation provenance', async () => {
    render(<LiteratureRelatedDiscovery item={item} />)
    fireEvent.click(screen.getByRole('button', { name: 'Find references' }))
    await screen.findByText('Related paper')
    fireEvent.click(screen.getByRole('button', { name: 'Stage in Inbox' }))

    await waitFor(() => expect(transact).toHaveBeenCalledTimes(1))
    expect(transact).toHaveBeenCalledWith({
      kind: 'stage-candidate',
      candidate: {
        item: relatedItem,
        source: {
          provider: 'europe-pmc',
          externalId: 'europe-pmc:MED:123',
          sourceUrl: 'https://example.test/related',
          rawMetadata: {
            rootItemId: 'paper',
            rootMetadataRevision: 2,
            retrievedAt: 100,
            seedPaperId: 'europe-pmc:MED:999',
            directions: ['references']
          }
        },
        origin: { kind: 'manual-discovery' }
      }
    })
    expect(await screen.findByRole('button', { name: 'In Inbox' })).toBeTruthy()
  })

  it('pages with the returned resolution token and merges duplicate paper ids', async () => {
    related
      .mockResolvedValueOnce(
        result({
          records: [record],
          nextOffset: 1
        })
      )
      .mockResolvedValueOnce(
        result({
          records: [
            record,
            {
              paperId: 'europe-pmc:MED:456',
              retrievedAt: 101,
              item: { ...relatedItem, title: 'Second related paper' }
            }
          ],
          nextOffset: undefined
        })
      )
    render(<LiteratureRelatedDiscovery item={item} />)
    fireEvent.click(screen.getByRole('button', { name: 'Find references' }))
    await screen.findByText('Related paper')
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText('Second related paper')

    expect(related).toHaveBeenLastCalledWith(
      expect.objectContaining({
        offset: 1,
        resolutionToken: RESOLUTION_TOKEN,
        requestId: REQUEST_ID
      })
    )
    expect(screen.getAllByText('Related paper')).toHaveLength(1)
  })

  it('cancels an outstanding provider request when unmounted', async () => {
    const pending = new Promise<LiteratureRelatedResult>(() => undefined)
    related.mockReturnValueOnce(pending)
    const view = render(<LiteratureRelatedDiscovery item={item} />)
    fireEvent.click(screen.getByRole('button', { name: 'Find references' }))
    await waitFor(() => expect(related).toHaveBeenCalledTimes(1))
    await act(async () => view.unmount())
    expect(cancelRelated).toHaveBeenCalledWith({ requestId: REQUEST_ID })
  })
})

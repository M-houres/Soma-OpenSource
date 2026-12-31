// @vitest-environment jsdom
import { literatureItemInputSchema } from '@aipoch/literature-library/item'
import type {
  LiteratureChangedEvent,
  LiteratureItemView
} from '@aipoch/literature-library/contracts'
import type {
  LiteraturePublicationCheckRequest,
  LiteraturePublicationCheckResult,
  LiteraturePublicationCheckSnapshot
} from '@aipoch/literature-discovery/contracts'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiteraturePublicationCheck } from './LiteraturePublicationCheck'

const publicationCheck =
  vi.fn<(request: LiteraturePublicationCheckRequest) => Promise<LiteraturePublicationCheckResult>>()
let changed: ((event?: LiteratureChangedEvent) => void) | undefined
const onChanged = vi.fn((listener: typeof changed) => {
  changed = listener
  return () => {
    changed = undefined
  }
})

const item: LiteratureItemView = {
  id: 'paper',
  metadataRevision: 1,
  createdAt: 1,
  updatedAt: 1,
  attachments: [],
  collectionIds: [],
  projectIds: [],
  item: literatureItemInputSchema.parse({
    itemType: 'journalArticle',
    title: 'Paper',
    identifiers: [{ scheme: 'doi', value: '10.1234/paper' }]
  })
}
const snapshot: LiteraturePublicationCheckSnapshot = {
  doi: '10.1234/paper',
  checkedAt: 1700000000000,
  notices: [{ doi: '10.1234/notice', type: 'retraction', source: 'publisher', date: '2024-01-02' }]
}
const result = (
  extra: Partial<LiteraturePublicationCheckResult> = {}
): LiteraturePublicationCheckResult => ({
  itemId: item.id,
  metadataRevision: item.metadataRevision,
  ...extra
})

beforeEach(() => {
  changed = undefined
  publicationCheck.mockReset().mockResolvedValue(result())
  onChanged.mockClear()
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { literature: { publicationCheck, onChanged } }
  })
})
afterEach(cleanup)

describe('LiteraturePublicationCheck', () => {
  it('loads saved results without starting a Crossref check', async () => {
    render(<LiteraturePublicationCheck item={item} />)
    expect(await screen.findByText('Not checked')).toBeTruthy()
    expect(publicationCheck).toHaveBeenCalledWith({
      mode: 'get',
      itemId: item.id,
      expectedMetadataRevision: 1
    })
    expect(publicationCheck.mock.calls.every(([request]) => request.mode === 'get')).toBe(true)
    expect(screen.getByRole('button', { name: 'Check now' })).toBeTruthy()
  })

  it('disables checking when the reference has no unambiguous DOI', async () => {
    render(
      <LiteraturePublicationCheck
        item={{
          ...item,
          item: {
            ...item.item,
            identifiers: [
              { scheme: 'doi', value: '10.1234/one', isPrimary: true },
              { scheme: 'doi', value: '10.1234/two', isPrimary: false }
            ]
          }
        }}
      />
    )
    expect((screen.getByRole('button', { name: 'Check now' }) as HTMLButtonElement).disabled).toBe(
      true
    )
    expect(screen.getByText('Add one valid DOI to check this reference.')).toBeTruthy()
    expect(publicationCheck).not.toHaveBeenCalled()
  })

  it('renders saved notices as bounded plain text with DOI links', async () => {
    publicationCheck.mockResolvedValue(
      result({
        snapshot: {
          ...snapshot,
          notices: [
            snapshot.notices[0]!,
            { doi: '10.1234/concern', type: 'expression_of_concern', source: 'retraction-watch' },
            { doi: '10.1234/unknown', type: '<b>new-type</b>', source: 'crossref' }
          ]
        }
      })
    )
    const view = render(<LiteraturePublicationCheck item={item} />)
    await screen.findByText('Retraction notice')
    expect(screen.getByText('Expression of concern')).toBeTruthy()
    expect(screen.getByText('Publication update')).toBeTruthy()
    expect(screen.getByText('<b>new-type</b>')).toBeTruthy()
    expect(view.container.querySelector('b')).toBeNull()
    expect(screen.getByText('Retraction Watch via Crossref')).toBeTruthy()
    expect(screen.getByText('2024-01-02').getAttribute('datetime')).toBe('2024-01-02')
    expect(screen.getAllByRole('link')[0]?.getAttribute('href')).toBe(
      'https://doi.org/10.1234%2Fnotice'
    )
  })

  it('runs an explicit check and keeps the saved notice after a recoverable failure', async () => {
    publicationCheck.mockResolvedValue(result({ snapshot }))
    render(<LiteraturePublicationCheck item={item} />)
    await screen.findByText('Retraction notice')
    publicationCheck.mockRejectedValueOnce(new Error('network detail'))
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    await screen.findByRole('alert')
    expect(screen.getByText('Retraction notice')).toBeTruthy()
    expect(screen.queryByText('network detail')).toBeNull()
    publicationCheck.mockResolvedValue(result({ snapshot: { ...snapshot, notices: [] } }))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No related notices found.')).toBeTruthy()
    expect(publicationCheck).toHaveBeenLastCalledWith({
      mode: 'check',
      itemId: item.id,
      expectedMetadataRevision: 1
    })
  })

  it('reloads saved state after a library change and discards stale responses', async () => {
    const pending = Promise.withResolvers<LiteraturePublicationCheckResult>()
    publicationCheck.mockReturnValueOnce(pending.promise)
    const view = render(<LiteraturePublicationCheck item={item} />)
    await waitFor(() => expect(publicationCheck).toHaveBeenCalledTimes(1))
    publicationCheck.mockResolvedValue(result({ snapshot }))
    await act(async () => changed?.({ revision: 2, itemIds: [item.id] }))
    await screen.findByText('Retraction notice')
    await act(async () => pending.resolve(result({ snapshot: { ...snapshot, notices: [] } })))
    expect(screen.getByText('Retraction notice')).toBeTruthy()
    view.unmount()
    expect(changed).toBeUndefined()
  })

  it('does not request results for deleted items', () => {
    render(<LiteraturePublicationCheck item={{ ...item, deletedAt: 2 }} />)
    expect((screen.getByRole('button', { name: 'Check now' }) as HTMLButtonElement).disabled).toBe(
      true
    )
    expect(publicationCheck).not.toHaveBeenCalled()
  })
})

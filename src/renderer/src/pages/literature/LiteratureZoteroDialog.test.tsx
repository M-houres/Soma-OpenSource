// @vitest-environment jsdom
import { literatureItemInputSchema } from '@aipoch/literature-library/item'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { LiteratureZoteroDialog } from './LiteratureZoteroDialog'

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})
afterEach(cleanup)

const installCollector = (collect: (request: unknown) => unknown): void => {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      literature: {
        collect: (request: { kind: string }) =>
          request.kind === 'zotero-collections'
            ? Promise.resolve({
                entries: [],
                savedItemIds: [],
                failures: [],
                pdfCount: 0,
                collections: [{ key: 'COLLECT1', path: ['Research'] }]
              })
            : collect(request)
      }
    }
  })
}

const previewLibrary = async (): Promise<void> => {
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Preview Zotero library' }) as HTMLButtonElement).disabled
    ).toBe(false)
  )
  fireEvent.click(screen.getByRole('button', { name: 'Preview Zotero library' }))
}

const importButton = (): HTMLElement =>
  screen.getByRole('button', { name: /^Import (?:references|collections|\d+ references?)$/ })

describe('LiteratureZoteroDialog', () => {
  it('loads collections, previews the selected scope, and commits only selected references', async () => {
    const empty = { entries: [], savedItemIds: [], failures: [], pdfCount: 0 }
    const collect = vi.fn(async ({ kind }: { kind: string }) => {
      if (kind === 'zotero-collections')
        return { ...empty, collections: [{ key: 'COLLECT1', path: ['Research', 'Nested'] }] }
      if (kind === 'zotero-preview')
        return {
          ...empty,
          snapshotId: 'selection',
          entries: ['Alpha', 'Beta'].map((title) => ({
            key: title.padEnd(8, 'X'),
            title,
            item: literatureItemInputSchema.parse({
              itemType: 'journalArticle',
              title
            }),
            policy: 'reuse',
            pdfCount: 0,
            identity: { status: 'new', reason: 'new', identifiers: [], matches: [] }
          }))
        }
      return { ...empty, savedItemIds: ['item-1'], pdfCount: 1 }
    })
    Object.defineProperty(window, 'api', { configurable: true, value: { literature: { collect } } })
    render(<LiteratureZoteroDialog onClose={vi.fn()} />)
    fireEvent.click(await screen.findByRole('radio', { name: 'Research / Nested' }))
    await previewLibrary()
    await screen.findByText('Alpha')
    expect(collect).toHaveBeenLastCalledWith({
      kind: 'zotero-preview',
      collectionKey: 'COLLECT1'
    })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Beta' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search references' }), {
      target: { value: 'Alpha' }
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Search references' }), {
      target: { value: '' }
    })
    expect((screen.getByRole('checkbox', { name: 'Alpha' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: 'Beta' }) as HTMLInputElement).checked).toBe(false)
    fireEvent.click(importButton())
    await waitFor(() =>
      expect(collect).toHaveBeenLastCalledWith({
        kind: 'zotero-commit',
        snapshotId: 'selection',
        keys: ['AlphaXXX'],
        includePdfs: true
      })
    )
    await screen.findByRole('heading', { name: 'Import complete' })
  })

  it('shows partial PDF failures and retries the committed selection', async () => {
    const collect = vi
      .fn()
      .mockResolvedValueOnce({
        snapshotId: 'preview-1',
        entries: [
          {
            key: 'ABCDEFGH',
            title: 'A reference',
            item: literatureItemInputSchema.parse({
              itemType: 'journalArticle',
              title: 'A reference'
            }),
            policy: 'reuse',
            pdfCount: 1,
            identity: { status: 'new', reason: 'new', identifiers: [], matches: [] }
          }
        ],
        savedItemIds: [],
        failures: [],
        pdfCount: 0
      })
      .mockResolvedValueOnce({
        entries: [],
        savedItemIds: ['item-1'],
        failures: [{ key: 'PDFKEY01', message: 'Missing PDF' }],
        pdfCount: 0
      })
      .mockResolvedValueOnce({ entries: [], savedItemIds: ['item-1'], failures: [], pdfCount: 1 })
    installCollector(collect)
    render(<LiteratureZoteroDialog onClose={vi.fn()} />)
    await previewLibrary()
    await screen.findByText('A reference')
    fireEvent.click(importButton())
    await screen.findByText('PDFKEY01: Missing PDF')
    fireEvent.click(screen.getByRole('button', { name: 'Retry PDFs' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry PDFs' })).toBeNull())
    expect(collect.mock.calls[1]).toEqual(collect.mock.calls[2])
    expect(screen.getByRole('heading', { name: 'Import complete' })).toBeTruthy()
  })

  it('clears a stale preview and retries with a fresh preview request', async () => {
    const collect = vi
      .fn()
      .mockResolvedValueOnce({
        snapshotId: 'old',
        entries: [
          {
            key: 'ABCDEFGH',
            title: 'Paper',
            item: literatureItemInputSchema.parse({
              itemType: 'journalArticle',
              title: 'Paper'
            }),
            policy: 'reuse',
            pdfCount: 0,
            identity: { status: 'new', reason: 'new', identifiers: [], matches: [] }
          }
        ],
        savedItemIds: [],
        failures: [],
        pdfCount: 0
      })
      .mockRejectedValueOnce(new Error('Error invoking remote method: ZOTERO_PREVIEW_CHANGED'))
      .mockResolvedValueOnce({
        snapshotId: 'fresh',
        entries: [],
        savedItemIds: [],
        failures: [],
        pdfCount: 0
      })
    installCollector(collect)
    render(<LiteratureZoteroDialog onClose={vi.fn()} />)
    fireEvent.click(await screen.findByRole('radio', { name: 'Research' }))
    await previewLibrary()
    await screen.findByText('New reference')
    fireEvent.click(importButton())
    await screen.findByText(
      'The library changed since this preview. Preview again before importing.'
    )
    expect(screen.queryByText('Paper')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(collect).toHaveBeenLastCalledWith({
        kind: 'zotero-preview',
        collectionKey: 'COLLECT1'
      })
    )
    await screen.findByText('No valid references found.')
  })

  it('excludes review and conflict rows by default and edits import metadata in a new snapshot', async () => {
    const item = literatureItemInputSchema.parse({
      itemType: 'journalArticle',
      title: 'Wrong title',
      identifiers: [{ scheme: 'doi', value: '10.1234/wrong' }]
    })
    const initial = {
      snapshotId: 'old-edit',
      savedItemIds: [],
      failures: [],
      pdfCount: 0,
      entries: [
        {
          key: 'ABCDEFGH',
          title: item.title,
          item,
          policy: 'reuse',
          pdfCount: 0,
          identity: {
            status: 'conflict',
            reason: 'conflict',
            identifiers: item.identifiers,
            matches: [{ title: 'Local title', identifiers: [] }]
          }
        }
      ]
    }
    const revised = {
      ...initial,
      snapshotId: 'new-edit',
      entries: [
        {
          ...initial.entries[0],
          title: 'Corrected title',
          item: { ...item, title: 'Corrected title' },
          identity: { ...initial.entries[0].identity, status: 'review', reason: 'title' }
        }
      ]
    }
    const collect = vi
      .fn()
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(revised)
      .mockResolvedValueOnce({ entries: [], savedItemIds: ['existing'], failures: [], pdfCount: 0 })
    installCollector(collect)
    render(<LiteratureZoteroDialog onClose={vi.fn()} />)
    await previewLibrary()
    await screen.findByText('Identifier conflict')
    expect(
      (screen.getByRole('checkbox', { name: /Wrong title/ }) as HTMLInputElement).disabled
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Review Wrong title' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit import metadata' }))
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Corrected title' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(collect).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          kind: 'zotero-revise',
          snapshotId: 'old-edit',
          key: 'ABCDEFGH',
          item: expect.objectContaining({ title: 'Corrected title' })
        })
      )
    )
    await screen.findByText('Corrected title')
    const checkbox = screen.getByRole('checkbox', {
      name: /Corrected title/
    }) as HTMLInputElement
    expect(checkbox.checked).toBe(false)
    fireEvent.click(checkbox)
    fireEvent.click(importButton())
    await waitFor(() =>
      expect(collect).toHaveBeenLastCalledWith({
        kind: 'zotero-commit',
        snapshotId: 'new-edit',
        keys: ['ABCDEFGH'],
        includePdfs: true
      })
    )
  })

  it('selects the separate-copy policy before enabling a conflicting row', async () => {
    const item = literatureItemInputSchema.parse({ itemType: 'journalArticle', title: 'Conflict' })
    const initial = {
      snapshotId: 'original',
      entries: [
        {
          key: 'ABCDEFGH',
          title: item.title,
          item,
          policy: 'reuse',
          pdfCount: 0,
          identity: { status: 'conflict', reason: 'conflict', identifiers: [], matches: [] }
        }
      ],
      savedItemIds: [],
      failures: [],
      pdfCount: 0
    }
    const revised = {
      ...initial,
      snapshotId: 'separate-reviewed',
      entries: [{ ...initial.entries[0], policy: 'separate' }]
    }
    const collect = vi.fn().mockResolvedValueOnce(initial).mockResolvedValueOnce(revised)
    installCollector(collect)
    render(<LiteratureZoteroDialog onClose={vi.fn()} />)
    await previewLibrary()
    await screen.findByText('Identifier conflict')
    expect((screen.getByRole('checkbox', { name: /Conflict/ }) as HTMLInputElement).disabled).toBe(
      true
    )
    fireEvent.click(screen.getByRole('button', { name: 'Review Conflict' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'When identifiers match' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Keep as separate reference' }))
    await waitFor(() =>
      expect(collect).toHaveBeenLastCalledWith({
        kind: 'zotero-revise',
        snapshotId: 'original',
        key: 'ABCDEFGH',
        policy: 'separate'
      })
    )
    const checkbox = screen.getByRole('checkbox', { name: /Conflict/ }) as HTMLInputElement
    expect(checkbox.disabled).toBe(false)
    expect(checkbox.checked).toBe(true)
  })

  it('imports an empty collection hierarchy without requiring a reference selection', async () => {
    const collect = vi
      .fn()
      .mockResolvedValueOnce({
        snapshotId: 'empty-library',
        entries: [],
        collectionCount: 2,
        savedItemIds: [],
        failures: [],
        pdfCount: 0
      })
      .mockResolvedValueOnce({
        entries: [],
        savedItemIds: [],
        collectionCount: 2,
        failures: [],
        pdfCount: 0
      })
    installCollector(collect)
    render(<LiteratureZoteroDialog onClose={vi.fn()} />)
    await previewLibrary()
    await screen.findByText('Collections: 2')
    expect((importButton() as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(importButton())
    await waitFor(() =>
      expect(collect).toHaveBeenCalledWith({
        kind: 'zotero-commit',
        snapshotId: 'empty-library',
        keys: [],
        includePdfs: true
      })
    )
  })

  it('explains local API failures and retries the same preview', async () => {
    const collect = vi
      .fn()
      .mockRejectedValueOnce(new Error('Error invoking remote method: ZOTERO_LOCAL_API_DISABLED'))
      .mockResolvedValueOnce({
        entries: [],
        savedItemIds: [],
        failures: [],
        pdfCount: 0
      })
    installCollector(collect)
    render(<LiteratureZoteroDialog onClose={vi.fn()} />)
    fireEvent.click(await screen.findByRole('radio', { name: 'Research' }))
    await previewLibrary()
    await screen.findByText(
      'In Zotero, open Settings → Advanced and enable “Allow other applications on this computer to communicate with Zotero”, then try again.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('No valid references found.')
    expect(collect).toHaveBeenNthCalledWith(2, {
      kind: 'zotero-preview',
      collectionKey: 'COLLECT1'
    })
  })
})

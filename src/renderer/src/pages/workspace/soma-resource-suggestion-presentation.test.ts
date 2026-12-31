import { describe, expect, it } from 'vitest'

import type { DatabaseAccessPath } from '../../../../shared/soma-database-access'
import {
  dismissSomaSuggestionBatch,
  isSomaSuggestionBatchDismissed,
  isSomaSuggestResourceActivity,
  readSomaResourceSuggestionResult,
  resetSomaSuggestionDismissals,
  somaSuggestionAction,
  somaSuggestionBatchKey,
  type SomaSuggestionStatus,
  type SomaSuggestionType
} from './soma-resource-suggestion-presentation'

type RawItem = {
  id: string
  type: SomaSuggestionType
  name: string
  description: string
  status: SomaSuggestionStatus
  accessPath?: DatabaseAccessPath
  contextLabel?: string
}

const item = (overrides: Partial<RawItem> & Pick<RawItem, 'id' | 'type' | 'status'>): RawItem => ({
  name: overrides.id,
  description: `${overrides.id} description`,
  ...overrides
})

const accepted = (items: RawItem[]): { accepted: true; items: RawItem[] } => ({
  accepted: true,
  items
})

describe('readSomaResourceSuggestionResult', () => {
  it('keeps at most three actionable resources', () => {
    const suggestion = readSomaResourceSuggestionResult(
      accepted([
        item({ id: 'a', type: 'skill', status: 'not_installed' }),
        item({ id: 'b', type: 'connector', status: 'not_connected' }),
        item({ id: 'c', type: 'database', status: 'paid', accessPath: 'paid' }),
        item({ id: 'd', type: 'expert', status: 'not_installed' })
      ])
    )

    expect(suggestion?.items.map((entry) => entry.id)).toEqual(['a', 'b', 'c'])
    expect(suggestion?.batchKey).toBe('connector:b|database:c|skill:a')
  })

  it('drops installed, connected, and duplicate resources', () => {
    const suggestion = readSomaResourceSuggestionResult(
      accepted([
        item({ id: 'a', type: 'skill', status: 'installed' }),
        item({ id: 'b', type: 'connector', status: 'connected' }),
        item({ id: 'c', type: 'database', status: 'directory_only', accessPath: 'directory' }),
        item({ id: 'c', type: 'database', status: 'directory_only', accessPath: 'directory' })
      ])
    )

    expect(suggestion?.items.map((entry) => entry.id)).toEqual(['c'])
  })

  it('returns undefined for declined or empty batches so raw output stays visible', () => {
    expect(
      readSomaResourceSuggestionResult({ accepted: false, reason: 'already-suggested' })
    ).toBeUndefined()
    expect(readSomaResourceSuggestionResult(accepted([]))).toBeUndefined()
    expect(
      readSomaResourceSuggestionResult(
        accepted([item({ id: 'a', type: 'skill', status: 'installed' })])
      )
    ).toBeUndefined()
  })

  it('unwraps stringified, structured, and content-wrapped payloads', () => {
    const payload = accepted([item({ id: 'a', type: 'skill', status: 'not_installed' })])

    expect(readSomaResourceSuggestionResult(JSON.stringify(payload))?.items).toHaveLength(1)
    expect(readSomaResourceSuggestionResult({ structuredContent: payload })?.items).toHaveLength(1)
    expect(
      readSomaResourceSuggestionResult({
        content: [{ type: 'text', text: JSON.stringify(payload) }]
      })?.items
    ).toHaveLength(1)
  })

  it('takes the first context label from the batch', () => {
    const suggestion = readSomaResourceSuggestionResult(
      accepted([
        item({ id: 'a', type: 'skill', status: 'not_installed', contextLabel: '环境准备' }),
        item({ id: 'b', type: 'connector', status: 'not_connected', contextLabel: '环境准备' })
      ])
    )

    expect(suggestion?.contextLabel).toBe('环境准备')
  })
})

describe('somaSuggestionBatchKey', () => {
  it('is order-insensitive', () => {
    expect(
      somaSuggestionBatchKey([
        { id: 'b', type: 'connector' },
        { id: 'a', type: 'skill' }
      ])
    ).toBe(
      somaSuggestionBatchKey([
        { id: 'a', type: 'skill' },
        { id: 'b', type: 'connector' }
      ])
    )
  })
})

describe('somaSuggestionAction', () => {
  it('maps each actionable status to one button', () => {
    expect(somaSuggestionAction({ type: 'skill', status: 'not_installed' })).toBe('install')
    expect(somaSuggestionAction({ type: 'skill', status: 'installed' })).toBeUndefined()
    expect(somaSuggestionAction({ type: 'connector', status: 'not_connected' })).toBe('connect')
    expect(somaSuggestionAction({ type: 'expert', status: 'not_installed' })).toBe('specialist')
  })

  it.each([
    ['connector', 'open'],
    ['browser', 'open'],
    ['paid', 'details'],
    ['application', 'details'],
    ['directory', 'details']
  ] as const)('maps database access path %s to %s', (accessPath, action) => {
    expect(
      somaSuggestionAction({
        type: 'database',
        status: accessPath === 'connector' ? 'not_connected' : 'not_installed',
        accessPath
      })
    ).toBe(action)
  })

  it('never offers a purchase CTA for paid or application databases', () => {
    expect(somaSuggestionAction({ type: 'database', status: 'paid', accessPath: 'paid' })).toBe(
      'details'
    )
    expect(
      somaSuggestionAction({
        type: 'database',
        status: 'needs_application',
        accessPath: 'application'
      })
    ).toBe('details')
  })
})

describe('suggestion dismissals', () => {
  it('dismisses a batch for the rest of the session', () => {
    resetSomaSuggestionDismissals()
    expect(isSomaSuggestionBatchDismissed('skill:a')).toBe(false)
    dismissSomaSuggestionBatch('skill:a')
    expect(isSomaSuggestionBatchDismissed('skill:a')).toBe(true)
  })
})

describe('isSomaSuggestResourceActivity', () => {
  it.each([
    'suggest_resource',
    'Suggest Resource',
    'mcp__skills__suggest_resource',
    'skills/suggest_resource',
    'skills:suggest_resource'
  ])('recognizes %s', (identity) => {
    expect(isSomaSuggestResourceActivity(identity)).toBe(true)
  })

  it('rejects unrelated identities', () => {
    expect(isSomaSuggestResourceActivity('search_resources')).toBe(false)
    expect(isSomaSuggestResourceActivity(undefined)).toBe(false)
  })
})

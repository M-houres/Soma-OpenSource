import { describe, expect, it } from 'vitest'

import { shouldOpenLiteratureCollectionsByDefault } from './literature-collections-layout'

describe('literature collections panel responsive default', () => {
  it('opens on wide windows and keeps the table unobstructed on narrower windows', () => {
    expect(shouldOpenLiteratureCollectionsByDefault({ matches: true })).toBe(true)
    expect(shouldOpenLiteratureCollectionsByDefault({ matches: false })).toBe(false)
    expect(shouldOpenLiteratureCollectionsByDefault(undefined)).toBe(true)
  })
})

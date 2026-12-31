import { describe, expect, it } from 'vitest'

import { isManagedModelsOnlyMode } from './product-mode'

describe('isManagedModelsOnlyMode', () => {
  it('enables the managed-only customer surface in production builds', () => {
    expect(isManagedModelsOnlyMode({ PROD: true })).toBe(true)
  })

  it('keeps the internal provider surface available outside production builds', () => {
    expect(isManagedModelsOnlyMode({ PROD: false })).toBe(false)
  })

  it('allows an explicit internal production override', () => {
    expect(
      isManagedModelsOnlyMode({
        PROD: true,
        VITE_SOMA_ALLOW_CUSTOM_PROVIDERS: '1'
      })
    ).toBe(false)
  })
})

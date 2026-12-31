import { describe, expect, it } from 'vitest'

import { createLogoParticles, resolveLogoFrame } from './open-science-logo-motion'

describe('OpenScience logo motion', () => {
  it('gathers the particles and then holds the solid mark', () => {
    expect(resolveLogoFrame(0, 4200, false).mode).toBe('gather')
    expect(resolveLogoFrame(2855, 4200, false).mode).toBe('gather')
    expect(resolveLogoFrame(2856, 4200, false).mode).toBe('gather')
    expect(resolveLogoFrame(2856, 4200, false).progress).toBeCloseTo(0.84, 3)
    expect(resolveLogoFrame(2856, 4200, false).progress).toBeCloseTo(
      resolveLogoFrame(2855, 4200, false).progress,
      3
    )
    expect(resolveLogoFrame(3400, 4200, false).progress).toBeGreaterThan(0.84)
    expect(resolveLogoFrame(4199, 4200, false).progress).toBeGreaterThan(0.99)
    expect(resolveLogoFrame(4200, 4200, false)).toEqual({ mode: 'hold', progress: 1 })
    expect(resolveLogoFrame(8400, 4200, false)).toEqual({ mode: 'hold', progress: 1 })
  })

  it('resolves to a static complete logo when reduced motion is requested', () => {
    expect(resolveLogoFrame(0, 4200, true)).toEqual({ mode: 'hold', progress: 1 })
    expect(resolveLogoFrame(2400, 4200, true)).toEqual({ mode: 'hold', progress: 1 })
  })

  it('creates a deterministic particle field for a given canvas and seed', () => {
    const metrics = { width: 448, height: 448, dpr: 2 }

    const first = createLogoParticles(metrics, 42)
    const second = createLogoParticles(metrics, 42)
    const different = createLogoParticles(metrics, 43)

    expect(first).toHaveLength(1512)
    expect(second).toEqual(first)
    expect(different).not.toEqual(first)
  })
})

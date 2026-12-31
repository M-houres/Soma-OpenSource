import { describe, expect, it } from 'vitest'

import type { BundledSkill } from '@aipoch/skills'

import { canonicalProjectedSkill } from './projected-skill-identity'

const skill = (id: string, name = id): BundledSkill => ({
  id,
  name,
  displayName: name,
  description: '',
  source: 'imported',
  updatedAt: '1.0.0',
  sourceDir: 'unused'
})

describe('canonicalProjectedSkill', () => {
  it('rewrites a retired codar id and name to the current public identity', () => {
    const projected = canonicalProjectedSkill(
      skill('codar-single-cell-virtual-cell-skill-34489bc511b1')
    )
    expect(projected).toMatchObject({
      id: 'single-cell-metabolite-communication',
      name: 'single-cell-metabolite-communication'
    })
  })

  it('rewrites a retired name even when the installed id uses the imported prefix', () => {
    const projected = canonicalProjectedSkill(
      skill(
        'imported-codar-single-cell-virtual-cell-skill-34489bc511b1',
        'codar-single-cell-virtual-cell-skill-34489bc511b1'
      )
    )
    expect(projected).toMatchObject({
      id: 'single-cell-metabolite-communication',
      name: 'single-cell-metabolite-communication'
    })
  })

  it('keeps local installation addresses that were never renamed', () => {
    const imported = skill('imported-route-skill', 'route-skill')
    expect(canonicalProjectedSkill(imported)).toBe(imported)
  })
})

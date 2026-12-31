import { describe, expect, it } from 'vitest'

import {
  formatSomaToolDisplayName,
  formatSomaUserFacingBrand,
  isSomaInternalToolIdentity
} from './soma-tool-display'

describe('Soma tool display branding', () => {
  it('projects managed MCP tool identities into Soma labels', () => {
    expect(formatSomaToolDisplayName('mcp__open-science-notebook__notebook_execute')).toBe(
      'Soma Notebook · Notebook Execute'
    )
    expect(formatSomaToolDisplayName('open-science-plan/generate_plan')).toBe(
      'Soma 研究规划 · Generate Plan'
    )
    expect(formatSomaToolDisplayName('Open-Science')).toBe('Soma')
  })

  it('does not rewrite the real Open Science Framework source name', () => {
    expect(formatSomaToolDisplayName('Open Science Framework')).toBe('Open Science Framework')
    expect(formatSomaUserFacingBrand('Open Science Framework')).toBe('Open Science Framework')
  })

  it('sanitizes only internal product spellings used in UI chrome', () => {
    expect(formatSomaUserFacingBrand('Open-Science Notebook is ready')).toBe(
      'Soma Notebook is ready'
    )
    expect(formatSomaUserFacingBrand('OpenScience runtime')).toBe('Soma runtime')
  })

  it('recognizes raw internal tool identities so they can stay out of subtitles', () => {
    expect(isSomaInternalToolIdentity('mcp__open-science-notebook__manage_environments')).toBe(true)
    expect(isSomaInternalToolIdentity('open-science-notebook/notebook_execute')).toBe(true)
    expect(isSomaInternalToolIdentity('Open-Science')).toBe(true)
    expect(isSomaInternalToolIdentity('Manage environments')).toBe(false)
    expect(isSomaInternalToolIdentity('Open Science Framework')).toBe(false)
  })
})

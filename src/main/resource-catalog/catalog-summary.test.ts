import { describe, expect, it } from 'vitest'

import { buildBundledResourceCatalog } from './bundled-resource-catalog'
import {
  formatSomaResourceCatalogSystemPrompt,
  summarizeSomaResourceCatalog
} from './catalog-summary'

describe('Soma resource catalog summary', () => {
  it('reports the complete bundled product inventory', () => {
    expect(summarizeSomaResourceCatalog()).toEqual({
      skills: {
        canonical: 1_060,
        somaOfficial: 578,
        cloudPackages: 482,
        preinstalled: 25,
        groups: 36,
        installed: 0
      },
      connectors: {
        discoverable: 37,
        connected: 0
      },
      databases: {
        discoverable: 248
      },
      specialists: {
        discoverable: 38,
        preinstalled: 3
      }
    })
  })

  it('derives installed and connected counts from the current runtime catalog', () => {
    const catalog = buildBundledResourceCatalog()
    const skill = catalog.find((entry) => entry.type === 'skill')!
    const connector = catalog.find((entry) => entry.type === 'connector')!
    const current = buildBundledResourceCatalog({
      installedNames: new Set([skill.name, `mcp-${connector.id}`]),
      connectedConnectorIds: new Set([connector.id])
    })

    expect(summarizeSomaResourceCatalog(current)).toMatchObject({
      skills: { installed: 1 },
      connectors: { connected: 1 }
    })
  })

  it('marks bundled preinstalled Specialists as installed catalog entries', () => {
    const specialists = buildBundledResourceCatalog().filter((entry) => entry.type === 'expert')

    expect(
      specialists.filter((entry) => entry.preinstalled && entry.status === 'installed')
    ).toHaveLength(3)
    expect(specialists.filter((entry) => !entry.preinstalled)).toHaveLength(35)
  })

  it('formats catalog, device, and Session status without conflating them', () => {
    const prompt = formatSomaResourceCatalogSystemPrompt(summarizeSomaResourceCatalog(), {
      installed: 81,
      enabled: 48
    })

    expect(prompt).toContain('1,060 canonical Skills')
    expect(prompt).toContain('578 Soma official entries')
    expect(prompt).toContain('482 cloud extension packages')
    expect(prompt).toContain('81 Skills are installed')
    expect(prompt).toContain('48 are enabled')
    expect(prompt).toContain('37 built-in Connectors')
    expect(prompt).toContain('248 research data sources')
    expect(prompt).toContain('38 Specialists')
    expect(prompt).toContain('3 preinstalled Specialists')
    expect(prompt).toContain('Never count or inventory Soma resources by scanning host files')
  })
})

import { describe, expect, it } from 'vitest'

import type { SomaResourceCatalog } from '../src/shared/soma-resource-catalog'
import { somaResourceCatalogSchema } from '../src/shared/soma-resource-catalog'
import {
  SOMA_DATABASE_SOURCE_DOMAINS,
  presentDatabaseSourceConnector
} from '../src/renderer/src/pages/soma/soma-database-source-catalog'
import { SOMA_DATABASE_SOURCES } from '../src/renderer/src/pages/soma/soma-database-sources.generated'
import { SOMA_CLOUD_SKILLS } from '../src/renderer/src/pages/soma/soma-cloud-skills.generated'
import { checkSomaResourceCatalog } from './check-soma-resource-catalog.mts'

const group = {
  id: 'evidence-synthesis',
  name: '证据综合',
  category: '证据与传播',
  skillIds: ['literature-review']
} as const

const presentation = {
  id: 'literature-review',
  name: '系统文献综述',
  description: '按预设检索与纳排标准组织可复现的文献综述。',
  groupId: group.id,
  source: 'cloud' as const
}

const versionTwoCatalog = (): SomaResourceCatalog =>
  ({
    version: '2026-11-23.1',
    schemaVersion: 2,
    minHostVersion: '2.0.0',
    issuedAt: '2026-11-23T00:00:00.000Z',
    skillGroups: [group],
    skillPresentation: [presentation],
    databaseDomains: SOMA_DATABASE_SOURCE_DOMAINS.map((domain) => ({
      id: domain.id,
      sourceCategoryIds: [...domain.sourceCategoryIds],
      zhLabel: domain.zhLabel,
      enLabel: domain.enLabel,
      zhDescription: domain.zhDescription,
      enDescription: domain.enDescription
    })),
    databases: SOMA_DATABASE_SOURCES.map((source) => ({
      ...source,
      capabilities: [...source.capabilities],
      limitations: [...source.limitations],
      responseFormats: [...source.responseFormats],
      tags: [...source.tags]
    })),
    databaseAccess: SOMA_DATABASE_SOURCES.map((source) => {
      const connector = presentDatabaseSourceConnector(source, 'en')
      return {
        databaseId: source.id,
        name: source.name,
        accessState: source.accessState,
        readiness: source.readiness,
        ...(connector ? { connectorId: connector.id } : {}),
        officialHome: source.officialHome,
        license: source.licenseTerms,
        auth: source.authType,
        capabilities: [...source.capabilities]
      }
    })
  }) satisfies SomaResourceCatalog

describe('Soma resource catalog checks', () => {
  it('accepts a complete schema-v2 snapshot with a 2.0 host floor', () => {
    const result = checkSomaResourceCatalog(versionTwoCatalog())
    expect(result.errors).toEqual([])
    expect(result.summary.skillPresentation).toBe(1)
    expect(result.summary.databases).toBe(SOMA_DATABASE_SOURCES.length)
    expect(result.summary.databaseAccess).toBe(SOMA_DATABASE_SOURCES.length)
    expect(result.summary.connectorBackedDatabases).toBeGreaterThan(0)
  })

  it('rejects a schema-v2 snapshot that an older host could half-understand', () => {
    const missingFloor: SomaResourceCatalog = { ...versionTwoCatalog() }
    delete missingFloor.minHostVersion
    expect(checkSomaResourceCatalog(missingFloor).errors).toContain(
      'schemaVersion 2 requires minHostVersion of at least 2.0.0'
    )

    const oldFloor: SomaResourceCatalog = { ...versionTwoCatalog(), minHostVersion: '1.9.0' }
    expect(checkSomaResourceCatalog(oldFloor).errors).toContain(
      'schemaVersion 2 requires minHostVersion >= 2.0.0 (found 1.9.0)'
    )

    const incomplete: SomaResourceCatalog = { ...versionTwoCatalog() }
    delete incomplete.skillPresentation
    delete incomplete.databaseAccess
    expect(checkSomaResourceCatalog(incomplete).errors).toEqual(
      expect.arrayContaining([
        'schemaVersion 2 requires a complete skillPresentation snapshot',
        'schemaVersion 2 requires a complete databaseAccess snapshot'
      ])
    )
  })

  it('rejects duplicate or dangling presentation records and unknown connectors', () => {
    const duplicate: SomaResourceCatalog = {
      ...versionTwoCatalog(),
      skillPresentation: [presentation, { ...presentation, name: '重复项' }],
      databaseAccess: [
        {
          databaseId: 'SOMA-DB-9999',
          name: 'Unknown',
          accessState: 'directory',
          readiness: 'BROWSER_FLOW',
          connectorId: 'missing-connector',
          officialHome: 'https://example.test',
          license: '',
          auth: '',
          capabilities: []
        }
      ]
    }
    const errors = checkSomaResourceCatalog(duplicate).errors
    expect(errors).toContain('Duplicate Skill presentation id: literature-review')
    expect(errors).toContain('Database access "SOMA-DB-9999" references an unknown database')
    expect(errors).toContain(
      'Database access "SOMA-DB-9999" references unknown connector "missing-connector"'
    )
  })

  it('keeps the parser compatible with legacy schema-v1 catalogs', () => {
    const legacy = somaResourceCatalogSchema.parse({
      version: '2026-01-01.1',
      skillGroups: [group]
    })
    expect(legacy.schemaVersion).toBeUndefined()
    expect(legacy.skillPresentation).toBeUndefined()
    expect(checkSomaResourceCatalog(legacy).errors).toEqual([])
  })

  it('matches a marketplace that still publishes a retired Skill ID', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId) as
      ((typeof SOMA_CLOUD_SKILLS)[number] & { legacyId: string }) | undefined
    if (!renamed?.legacyId) throw new Error('Expected a renamed Skill fixture.')
    const catalog = somaResourceCatalogSchema.parse({
      version: '2026-01-01.1',
      skillGroups: [{ ...group, skillIds: [renamed.id] }]
    })

    const result = checkSomaResourceCatalog(catalog, {
      marketplaceSkillIds: new Set([renamed.legacyId])
    })

    expect(result.errors).toEqual([])
  })

  it('detects a catalog that lists the same Skill under its retired and current IDs', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId) as
      ((typeof SOMA_CLOUD_SKILLS)[number] & { legacyId: string }) | undefined
    if (!renamed?.legacyId) throw new Error('Expected a renamed Skill fixture.')
    const catalog = somaResourceCatalogSchema.parse({
      version: '2026-01-01.2',
      skillGroups: [{ ...group, skillIds: [renamed.legacyId, renamed.id] }],
      skillPresentation: [
        {
          id: renamed.legacyId,
          name: '旧名称',
          description: '旧描述',
          groupId: group.id,
          source: 'cloud'
        },
        {
          id: renamed.id,
          name: '新名称',
          description: '新描述',
          groupId: group.id,
          source: 'cloud'
        }
      ]
    })

    const result = checkSomaResourceCatalog(catalog)

    expect(result.errors).toContain(`Duplicate Skill "${renamed.id}" inside group "${group.id}"`)
    expect(result.errors).toContain(`Duplicate Skill presentation id: ${renamed.id}`)
  })
})

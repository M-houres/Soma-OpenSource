import { describe, expect, it } from 'vitest'

import {
  resolveSomaDatabaseSourcesWithAccess,
  resolveSomaDatabaseDomains,
  resolveSomaDatabaseSources,
  resolveSomaSkillGroups,
  resolveSomaSkillPresentationMap,
  resolveSomaSkillUniverse
} from './soma-resource-catalog-overrides'
import { SOMA_DATABASE_SOURCES } from './soma-database-sources.generated'
import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { SOMA_SKILL_GROUPS } from './soma-skill-group-catalog'
import { hasSomaDatabaseDirectRoute } from './soma-database-source-catalog'

const database = {
  ...SOMA_DATABASE_SOURCES[0]!,
  id: 'SOMA-DB-9001',
  slug: 'remote-only-source',
  name: 'Remote only source',
  englishName: 'Remote only source',
  monogram: 'RO'
}

describe('Soma resource catalog overrides', () => {
  it('falls back to the bundled catalog when the public config has no resources', () => {
    expect(resolveSomaSkillGroups(undefined)).toBe(SOMA_SKILL_GROUPS)
    expect(resolveSomaDatabaseSources(undefined)).toBe(SOMA_DATABASE_SOURCES)
  })

  it('derives routes from the bundled Connector map without a hosted override', () => {
    const sources = resolveSomaDatabaseSourcesWithAccess(undefined, 'zh-Hans')
    expect(sources.find((source) => source.id === 'SOMA-DB-0017')?.accessPath).toBe('connector')
    expect(sources.find((source) => source.id === 'SOMA-DB-0027')?.accessPath).toBe('connector')
    expect(sources.find((source) => source.id === 'SOMA-DB-0001')?.accessPath).toBe('browser')
    expect(
      hasSomaDatabaseDirectRoute(sources.find((source) => source.id === 'SOMA-DB-0027')!)
    ).toBe(true)
    expect(sources.filter((source) => source.accessPath === 'connector')).toHaveLength(65)
    expect(sources.filter((source) => source.accessPath === 'directory')).toHaveLength(41)
  })

  it('uses a published Skill grouping and derives its counts', () => {
    const groups = resolveSomaSkillGroups({
      version: 'test-1',
      skillGroups: [
        { id: 'new-group', name: 'New group', category: 'Methods', skillIds: ['a', 'b'] }
      ]
    })

    expect(groups).toEqual([
      {
        id: 'new-group',
        name: 'New group',
        description: '',
        category: 'Methods',
        count: 2,
        local: 0,
        cloud: 2,
        preinstalled: 0,
        skillIds: ['a', 'b']
      }
    ])
  })

  it('keeps the published local/cloud split when a packaged group is republished', () => {
    const packaged = SOMA_SKILL_GROUPS[0]!
    const groups = resolveSomaSkillGroups({
      version: 'republished',
      skillGroups: [
        {
          id: packaged.id,
          name: packaged.name,
          category: packaged.category,
          skillIds: packaged.skillIds
        }
      ]
    })

    expect(groups[0]).toMatchObject({
      count: packaged.count,
      local: packaged.local,
      cloud: packaged.cloud,
      preinstalled: packaged.preinstalled
    })
  })

  it('ignores the retired remote group taxonomy instead of replacing the packaged 36 groups', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId) as
      ((typeof SOMA_CLOUD_SKILLS)[number] & { legacyId: string }) | undefined
    if (!renamed?.legacyId) throw new Error('Expected a renamed Skill fixture.')
    const groups = resolveSomaSkillGroups({
      version: 'legacy',
      skillGroups: [
        { id: 'lit', name: '文献与证据', category: '证据与传播', skillIds: [renamed.legacyId] }
      ]
    })

    expect(groups).toBe(SOMA_SKILL_GROUPS)
  })

  it('applies retirements even when it falls back to the packaged group taxonomy', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId) as
      ((typeof SOMA_CLOUD_SKILLS)[number] & { legacyId: string }) | undefined
    if (!renamed?.legacyId) throw new Error('Expected a renamed Skill fixture.')
    const groups = resolveSomaSkillGroups({
      version: 'legacy-retirement',
      skillGroups: [
        { id: 'lit', name: '文献与证据', category: '证据与传播', skillIds: [renamed.legacyId] }
      ],
      revokedSkillIds: [renamed.id]
    })

    expect(groups).not.toBe(SOMA_SKILL_GROUPS)
    expect(groups.some((group) => group.skillIds.includes(renamed.id))).toBe(false)
  })

  it('rejects a catalog that mixes packaged and unknown group ids', () => {
    const packaged = SOMA_SKILL_GROUPS[0]!
    const groups = resolveSomaSkillGroups({
      version: 'transitional',
      skillGroups: [
        { id: packaged.id, name: packaged.name, category: packaged.category, skillIds: ['a'] },
        { id: 'unknown-group', name: 'Unknown group', category: 'Methods', skillIds: ['b'] }
      ]
    })

    expect(groups).toBe(SOMA_SKILL_GROUPS)
  })

  it('rejects a partial catalog that publishes only one packaged group', () => {
    const packaged = SOMA_SKILL_GROUPS[0]!
    const groups = resolveSomaSkillGroups({
      version: 'partial',
      skillGroups: [
        {
          id: packaged.id,
          name: packaged.name,
          category: packaged.category,
          skillIds: packaged.skillIds
        }
      ]
    })

    expect(groups).toBe(SOMA_SKILL_GROUPS)
  })

  it('accepts a complete packaged taxonomy with a newly published group', () => {
    const groups = resolveSomaSkillGroups({
      version: 'extended',
      skillGroups: [
        ...SOMA_SKILL_GROUPS.map((group) => ({
          id: group.id,
          name: group.name,
          category: group.category,
          skillIds: group.skillIds
        })),
        {
          id: 'new-research-area',
          name: 'New research area',
          category: 'Methods',
          skillIds: ['new-skill']
        }
      ]
    })

    expect(groups).toHaveLength(SOMA_SKILL_GROUPS.length + 1)
    expect(groups.at(-1)).toMatchObject({ id: 'new-research-area', count: 1 })
  })

  it('rejects a catalog that keeps every group id but truncates its memberships', () => {
    const groups = resolveSomaSkillGroups({
      version: 'skeleton',
      skillGroups: SOMA_SKILL_GROUPS.map((group) => ({
        id: group.id,
        name: group.name,
        category: group.category,
        skillIds: group.skillIds.slice(0, 1)
      }))
    })

    expect(groups).toBe(SOMA_SKILL_GROUPS)
  })

  it('canonicalizes retired Skill IDs in presentations and retirements', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId) as
      ((typeof SOMA_CLOUD_SKILLS)[number] & { legacyId: string }) | undefined
    if (!renamed?.legacyId) throw new Error('Expected a renamed Skill fixture.')
    const presentations = resolveSomaSkillPresentationMap({
      version: 'legacy-presentation',
      skillPresentation: [
        {
          id: renamed.legacyId,
          name: 'Renamed presentation',
          description: 'Remote presentation.',
          groupId: 'genomics',
          source: 'cloud'
        }
      ]
    })

    expect(presentations.get(renamed.id)?.name).toBe('Renamed presentation')

    const groups = resolveSomaSkillGroups({
      version: 'legacy-retirement',
      skillGroups: SOMA_SKILL_GROUPS.map((group) =>
        group.id === 'genomics'
          ? {
              id: group.id,
              name: group.name,
              category: group.category,
              skillIds: [renamed.id]
            }
          : {
              id: group.id,
              name: group.name,
              category: group.category,
              skillIds: group.skillIds
            }
      ),
      revokedSkillIds: [renamed.legacyId]
    })
    expect(groups).toHaveLength(SOMA_SKILL_GROUPS.length - 1)
    expect(groups.some((group) => group.id === 'genomics')).toBe(false)
    expect(groups.some((group) => group.skillIds.includes(renamed.id))).toBe(false)
  })

  it('replaces the database list with the published catalog', () => {
    const sources = resolveSomaDatabaseSources({
      version: 'test-1',
      databases: [database]
    })

    expect(sources).toHaveLength(1)
    expect(sources[0]?.id).toBe('SOMA-DB-9001')
  })

  it('retires individual Skills and database entries without rewriting the snapshot', () => {
    const groups = resolveSomaSkillGroups({
      version: 'test-2',
      skillGroups: [
        { id: 'group', name: 'Group', category: 'Methods', skillIds: ['keep', 'retire'] }
      ],
      revokedSkillIds: ['RETIRE']
    })
    expect(groups[0]?.skillIds).toEqual(['keep'])

    const sources = resolveSomaDatabaseSources({
      version: 'test-2',
      databases: [database],
      hiddenDatabaseIds: [database.id]
    })
    expect(sources).toEqual([])
  })

  it('applies a published database taxonomy instead of the bundled grouping', () => {
    const domains = resolveSomaDatabaseDomains({
      version: 'test-3',
      databaseDomains: [
        {
          id: 'combined',
          sourceCategoryIds: ['clinical-population', 'genomics-omics'],
          zhLabel: '合并分类',
          enLabel: 'Combined',
          zhDescription: '测试',
          enDescription: 'Test'
        }
      ]
    })
    expect(domains).toHaveLength(1)
    expect(domains[0]?.sourceCategoryIds).toEqual(['clinical-population', 'genomics-omics'])
  })

  it('ignores malformed remote data instead of breaking the bundled catalog', () => {
    expect(resolveSomaSkillGroups({ version: 'x', skillGroups: [{ id: 1 }] })).toBe(
      SOMA_SKILL_GROUPS
    )
    expect(resolveSomaDatabaseSources({ version: 'x', databases: [{ id: 'broken' }] })).toBe(
      SOMA_DATABASE_SOURCES
    )
  })

  it('applies published Skill presentation text and grouping to the picker universe', () => {
    const universe = resolveSomaSkillUniverse({
      version: 'test-4',
      skillGroups: [
        { id: 'published-group', name: 'Published group', category: 'Methods', skillIds: ['a'] }
      ],
      skillPresentation: [
        {
          id: 'a',
          name: 'Published Skill',
          description: 'Published description.',
          groupId: 'published-group',
          source: 'cloud'
        }
      ]
    })

    expect(universe).toEqual([
      expect.objectContaining({
        id: 'a',
        name: 'Published Skill',
        description: 'Published description.',
        groupId: 'published-group',
        groupName: 'Published group'
      })
    ])
  })

  it('applies published database access without changing the audited source identity', () => {
    const sources = resolveSomaDatabaseSourcesWithAccess(
      {
        version: 'test-5',
        databases: [database],
        databaseAccess: [
          {
            databaseId: database.id,
            name: 'Published source name',
            accessState: 'login',
            readiness: 'READY_API',
            connectorId: 'pubmed',
            lastVerifiedAt: '2026-12-05T00:00:00.000Z',
            officialHome: 'https://example.org/source',
            license: 'Published license',
            auth: 'Account required',
            capabilities: ['Search records', 'Download results']
          }
        ]
      },
      'en'
    )

    expect(sources[0]).toMatchObject({
      id: database.id,
      slug: database.slug,
      name: 'Published source name',
      accessState: 'login',
      accessPath: 'connector',
      readiness: 'READY_API',
      lastVerifiedAt: '2026-12-05T00:00:00.000Z',
      officialHome: 'https://example.org/source',
      licenseTerms: 'Published license',
      authType: 'Account required',
      capabilities: ['Search records', 'Download results']
    })
  })

  it('never blanks an audited source name when a published name is whitespace', () => {
    const sources = resolveSomaDatabaseSourcesWithAccess(
      {
        version: 'test-6',
        databases: [database],
        databaseAccess: [
          {
            databaseId: database.id,
            name: '   ',
            accessState: 'direct',
            readiness: 'READY_FILE',
            officialHome: 'https://example.org/source',
            license: 'Published license',
            auth: 'None',
            capabilities: []
          }
        ]
      },
      'en'
    )

    expect(sources[0]?.name).toBe(database.name)
  })
})

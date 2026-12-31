import { describe, expect, it } from 'vitest'

import type { SomaResourceSection, SomaSkillCatalogItem } from './resource-catalog'
import { subdivideOversizedSkillGroups } from './soma-skill-families'

const skill = (id: string): SomaSkillCatalogItem =>
  ({
    kind: 'installed',
    key: `installed:${id}`,
    skill: {
      id,
      name: id,
      displayName: id,
      description: '',
      source: 'featured',
      updatedAt: '2026-10-30T00:00:00.000Z',
      enabled: true
    }
  }) as SomaSkillCatalogItem

const group = (
  id: string,
  label: string,
  ids: string[]
): SomaResourceSection<SomaSkillCatalogItem>['groups'][number] => ({
  id,
  label,
  description: '',
  items: ids.map(skill),
  directions: []
})

describe('soma skill families', () => {
  it('renders the published taxonomy without a second splitting pass', () => {
    const section: SomaResourceSection<SomaSkillCatalogItem> = {
      id: 'life-sciences',
      label: '基因组与遗传',
      description: '',
      groups: [
        group(
          'big',
          '大方向',
          Array.from({ length: 20 }, (_, index) => `skill-${index}`)
        ),
        group('solo', '染色质与 ATAC/ChIP', ['encode'])
      ]
    }

    const [result] = subdivideOversizedSkillGroups([section], 'zh-Hans')

    expect(result).toBe(section)
    expect(result!.groups.map((candidate) => candidate.label)).toEqual([
      '大方向',
      '染色质与 ATAC/ChIP'
    ])
    expect(result!.groups.map((candidate) => candidate.items.length)).toEqual([20, 1])
  })
})

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  bundledSkillRoutingIndex,
  EMPTY_SKILL_ROUTING_INDEX,
  loadSkillRoutingIndex,
  parseSkillRoutingIndex,
  skillRoutingGroupLookup,
  skillRoutingIndexPath
} from './skill-routing-index'

describe('skill-routing-index', () => {
  it('parses valid groups and drops malformed entries', () => {
    const parsed = parseSkillRoutingIndex({
      version: 2,
      source: 'groups.json',
      groups: [
        {
          id: 'single-cell',
          name: '单细胞',
          category: '转录与单细胞',
          keywords: ['单细胞', 7, 'scRNA'],
          skillIds: ['trajectory', 3, 'cellranger']
        },
        { id: 'missing-name', skillIds: ['ignored'] },
        { id: 'empty', name: '空组', skillIds: [] }
      ]
    })

    expect(parsed).toEqual({
      version: 2,
      source: 'groups.json',
      groups: [
        {
          id: 'single-cell',
          name: '单细胞',
          category: '转录与单细胞',
          keywords: ['单细胞', 'scRNA'],
          skillIds: ['trajectory', 'cellranger']
        }
      ]
    })
  })

  it('degrades to an empty index when the file is missing or malformed', () => {
    const missing = loadSkillRoutingIndex(join(tmpdir(), 'soma-routing-index-does-not-exist.json'))
    expect(missing).toEqual(EMPTY_SKILL_ROUTING_INDEX)
    expect(parseSkillRoutingIndex({ groups: 'not-an-array' })).toEqual(EMPTY_SKILL_ROUTING_INDEX)
    expect(parseSkillRoutingIndex(null)).toEqual(EMPTY_SKILL_ROUTING_INDEX)
  })

  it('loads and caches a valid index', () => {
    const root = resolve(mkdtempSync(join(tmpdir(), 'soma-routing-index-')))
    // Refuse to touch the filesystem if mkdtemp ever hands back an unexpected path.
    expect(root.startsWith(`${resolve(tmpdir())}${sep}`)).toBe(true)
    try {
      const file = join(root, 'routing-index.json')
      writeFileSync(
        file,
        JSON.stringify({
          version: 1,
          groups: [{ id: 'lit', name: '文献与证据', keywords: ['检索'], skillIds: ['pubmed'] }]
        }),
        'utf8'
      )
      const first = loadSkillRoutingIndex(file)
      const second = loadSkillRoutingIndex(file)
      expect(first.groups).toHaveLength(1)
      expect(second).toBe(first)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('maps selector paths and names to their routing group', () => {
    const index = parseSkillRoutingIndex({
      version: 1,
      groups: [
        {
          id: 'single-cell',
          name: '单细胞',
          keywords: ['scRNA', '轨迹'],
          skillIds: ['trajectory-inference', 'cellranger']
        }
      ]
    })
    const groupFor = skillRoutingGroupLookup(index)

    expect(
      groupFor({ name: '轨迹推断', path: '/skills/os-trajectory-inference/SKILL.md' })
    ).toEqual({
      name: '单细胞',
      keywords: ['scRNA', '轨迹']
    })
    expect(groupFor({ name: 'cellranger' })).toEqual({
      name: '单细胞',
      keywords: ['scRNA', '轨迹']
    })
    expect(groupFor({ name: 'other', path: '/skills/os-other/SKILL.md' })).toBeUndefined()
  })

  it('resolves the packaged Skill root and rewrites asar to unpacked', () => {
    expect(skillRoutingIndexPath('/app/resources/app.asar')).toBe(
      join('/app/resources/app.asar.unpacked', 'resources', 'skills', 'routing-index.json')
    )
    expect(skillRoutingIndexPath('/repo')).toBe(
      join('/repo', 'resources', 'skills', 'routing-index.json')
    )
  })

  it('degrades to the empty index without runtime metadata', () => {
    expect(bundledSkillRoutingIndex()).toEqual(EMPTY_SKILL_ROUTING_INDEX)
  })
})

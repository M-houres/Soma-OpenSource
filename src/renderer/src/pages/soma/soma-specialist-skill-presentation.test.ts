import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  findSomaSpecialistExclusiveSkill,
  SOMA_SPECIALIST_EXCLUSIVE_SKILLS
} from './soma-specialist-skill-presentation'

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T

describe('Specialist package Skill presentation', () => {
  it('presents the package-only Skills in Chinese with factual descriptions', () => {
    for (const [id, presentation] of Object.entries(SOMA_SPECIALIST_EXCLUSIVE_SKILLS)) {
      expect(id).toMatch(/^[a-z0-9-]+$/u)
      expect(presentation.name).toMatch(/[\u3400-\u9fff]/u)
      expect(presentation.description).toMatch(/[\u3400-\u9fff]/u)
      expect(presentation.description.trim().length).toBeGreaterThanOrEqual(20)
      expect(findSomaSpecialistExclusiveSkill(`imported-${id}`)).toBe(presentation)
    }
  })

  it('resolves every Skill referenced by a bundled Specialist', () => {
    const seed = readJson<{
      specialists: Array<{ id: string; directory?: string; archive?: string; release?: string }>
    }>(path.resolve('resources/specialists/seed-catalog.json'))
    const local = new Set(
      readJson<{ skills: Array<{ id: string }> }>(
        path.resolve('resources/skills/manifest.json')
      ).skills.map((skill) => skill.id)
    )
    const cloud = new Set(
      readJson<{ skills: Array<{ id: string }> }>(
        path.resolve('resources/cloud-skills/all-skills.json')
      ).skills.map((skill) => skill.id)
    )
    const referenced = new Set<string>()

    for (const specialist of seed.specialists) {
      if (specialist.directory) {
        const packageFile = path.resolve(
          'resources/specialists',
          specialist.directory,
          'specialist.json'
        )
        const packageCatalog = readJson<{ skill_ids?: string[] }>(packageFile)
        for (const skillId of packageCatalog.skill_ids ?? []) referenced.add(skillId)
        continue
      }
      if (!specialist.archive) continue
      const releaseFile = specialist.release
        ? path.resolve('resources/specialists', specialist.release)
        : path.resolve(
            'resources/specialists',
            specialist.archive.replace(/\.zip$/u, '.release.json')
          )
      if (!existsSync(releaseFile)) continue
      const release = readJson<{
        defaults?: { skill_ids?: string[] }
        skills?: Array<{ id: string }>
      }>(releaseFile)
      for (const skillId of release.defaults?.skill_ids ?? []) referenced.add(skillId)
      for (const skill of release.skills ?? []) referenced.add(skill.id)
    }

    const unresolved = [...referenced].filter(
      (skillId) => !local.has(skillId) && !cloud.has(skillId)
    )
    expect(unresolved.sort()).toEqual(Object.keys(SOMA_SPECIALIST_EXCLUSIVE_SKILLS).sort())
  })
})

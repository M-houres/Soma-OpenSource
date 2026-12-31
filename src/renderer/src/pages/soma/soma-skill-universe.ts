import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { SOMA_OFFICIAL_SKILL_PRESENTATION } from './soma-official-skills.generated'
import {
  SOMA_PREINSTALLED_SKILL_ID_SET,
  SOMA_SKILL_ID_BY_LEGACY_ID,
  SOMA_SKILL_GROUPS,
  somaSkillCategoryId,
  type SomaSkillCategoryId
} from './soma-skill-group-catalog'
import type { SomaResourceSkillPresentation } from '../../../../shared/soma-resource-catalog'

export type SomaSkillUniverseSource = 'preinstalled' | 'local' | 'cloud'

// The canonical catalog contains 1072 Skills. Four host utilities are intentionally internal and
// never rendered as installable cards, so the user-selectable universe contains 1068 entries.
export const SOMA_SKILL_CANONICAL_TOTAL = 1072
export const SOMA_SKILL_VISIBLE_TOTAL = 1068

export type SomaSkillUniverseEntry = Readonly<{
  id: string
  name: string
  description: string
  groupId: string
  groupName: string
  category: string
  categoryId: SomaSkillCategoryId
  source: SomaSkillUniverseSource
}>

const cloudById = new Map(SOMA_CLOUD_SKILLS.map((skill) => [skill.id.toLocaleLowerCase(), skill]))

const normalizeId = (value: string): string => {
  const baseId = value.replace(/^imported-/iu, '').toLocaleLowerCase()
  return SOMA_SKILL_ID_BY_LEGACY_ID.get(baseId) ?? baseId
}

const displayFallback = (id: string): string => {
  if (!/(?:^|-)codar-/iu.test(id)) return id
  const readable = id
    .replace(/^codar-/iu, '')
    .replace(/-skill-[0-9a-f]+$/iu, '')
    .replace(/[-_]+/gu, ' ')
    .trim()
  return readable || 'Soma research skill'
}

export type SomaSkillUniversePresentation = Pick<
  SomaResourceSkillPresentation,
  'name' | 'description'
>

// Build from the same group snapshot the library renders, while allowing the signed catalog to
// publish presentation text independently of the executable. Group membership stays owned by the
// published groups so a Skill cannot drift into a different shelf based on two conflicting fields.
export const buildSomaSkillUniverse = (
  groups: readonly {
    id: string
    name: string
    category: string
    skillIds: readonly string[]
  }[],
  presentations: ReadonlyMap<string, SomaSkillUniversePresentation> = new Map()
): readonly SomaSkillUniverseEntry[] =>
  groups.flatMap((group) =>
    group.skillIds.map((rawId) => {
      const id = normalizeId(rawId)
      const cloud = cloudById.get(id)
      const local = SOMA_OFFICIAL_SKILL_PRESENTATION[id]
      const preinstalled = SOMA_PREINSTALLED_SKILL_ID_SET.has(id)
      const published = presentations.get(id)
      return {
        id,
        name: published?.name || cloud?.name || local?.name || displayFallback(id),
        description:
          published?.description || cloud?.description || local?.description || group.name,
        groupId: group.id,
        groupName: group.name,
        category: group.category,
        categoryId: somaSkillCategoryId(group.category),
        source: preinstalled ? 'preinstalled' : cloud ? 'cloud' : 'local'
      } satisfies SomaSkillUniverseEntry
    })
  )

export const SOMA_SKILL_UNIVERSE: readonly SomaSkillUniverseEntry[] =
  buildSomaSkillUniverse(SOMA_SKILL_GROUPS)

export const SOMA_SKILL_UNIVERSE_BY_ID = new Map(
  SOMA_SKILL_UNIVERSE.map((skill) => [skill.id, skill] as const)
)

export const SOMA_SKILL_GROUPS_BY_CATEGORY = new Map(
  [...new Set(SOMA_SKILL_GROUPS.map((group) => group.category))].map(
    (category) =>
      [
        somaSkillCategoryId(category),
        SOMA_SKILL_GROUPS.filter((group) => group.category === category)
      ] as const
  )
)

export const findSomaSkillUniverseEntry = (rawId: string): SomaSkillUniverseEntry | undefined =>
  SOMA_SKILL_UNIVERSE_BY_ID.get(normalizeId(rawId))

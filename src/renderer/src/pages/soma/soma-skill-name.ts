import type { SkillView } from '../../../../shared/settings'

import { canonicalSomaSkillId } from './resource-catalog'
import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { SOMA_OFFICIAL_SKILL_NAMES } from './soma-official-skill-names.generated'

const SOMA_CLOUD_SKILL_NAMES = new Map<string, string>(
  SOMA_CLOUD_SKILLS.map((skill) => [skill.id.toLocaleLowerCase(), skill.name] as const)
)

export const presentSomaSkillName = (skill: SkillView): string => {
  const baseId = canonicalSomaSkillId(skill.id)
  return (
    SOMA_OFFICIAL_SKILL_NAMES[baseId] ||
    SOMA_CLOUD_SKILL_NAMES.get(baseId) ||
    skill.displayName ||
    skill.name
  )
}

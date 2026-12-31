import type { BundledSkill } from '@aipoch/skills'

import { canonicalSomaSkillId } from '../../shared/soma-skill-aliases'

// Installed copies and marketplace snapshots can still carry a retired Skill id after a rename.
// Project the current public identity so directory names and SKILL.md frontmatter never expose the
// retired brand, while ids that were never renamed keep their exact installation address.
export const canonicalProjectedSkill = (skill: BundledSkill): BundledSkill => {
  const id = canonicalSomaSkillId(skill.id)
  const name = canonicalSomaSkillId(skill.name)
  return id === skill.id && name === skill.name ? skill : { ...skill, id, name }
}

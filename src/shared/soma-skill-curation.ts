// Marketplace curation is separate from the safety quarantine. The 1.2.0 product target
// includes every non-quarantined marketplace Skill in the 28 research packages, so this map is
// intentionally empty; safety exclusions remain in soma-skill-quarantine.ts.
export const SOMA_MARKETPLACE_SKILL_EXCLUSIONS: ReadonlyMap<string, string> = new Map<
  string,
  string
>([])

export const isSomaMarketplaceSkillExcluded = (id: string): boolean =>
  SOMA_MARKETPLACE_SKILL_EXCLUSIONS.has(id.trim().toLowerCase())

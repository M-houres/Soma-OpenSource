import { canonicalSomaSkillId } from './resource-catalog'
import { SOMA_OFFICIAL_SKILL_INTERNAL_IDS } from './soma-official-skills.generated'
import { SOMA_SKILL_GROUPS, SOMA_PREINSTALLED_SKILL_ID_SET } from './soma-skill-group-catalog'

type InstalledSkillIdentity = Readonly<{
  id: string
  name: string
}>

export type SomaSkillCounts = Readonly<{
  total: number
  preinstalled: number
  packages: number
  installed: number
  available: number
  personal: number
  discoverable: number
  community: number
}>

const normalizedSkillIdentity = (identity: InstalledSkillIdentity): string => {
  return canonicalSomaSkillId(identity.id)
}

const internalSkillIds = new Set(
  SOMA_OFFICIAL_SKILL_INTERNAL_IDS.map((id) => canonicalSomaSkillId(id))
)

const installedSkillIds = (skills: readonly InstalledSkillIdentity[]): ReadonlySet<string> => {
  const ids = new Set<string>()
  for (const skill of skills) {
    const importedId = normalizedSkillIdentity(skill)
    ids.add(skill.id.toLowerCase())
    ids.add(skill.name.toLowerCase())
    ids.add(importedId)
    ids.add('imported-' + importedId)
  }
  return ids
}

/**
 * Counts the official package catalog separately from the optional legacy community market.
 * The official total includes the four internal runtime Skills in the base package, while the
 * Skills page intentionally renders only user-invocable entries.
 */
export const buildSomaSkillCounts = (
  installedSkills: readonly InstalledSkillIdentity[],
  marketplaceSkills: readonly { id: string }[] = [],
  groups: readonly { skillIds: readonly string[] }[] = SOMA_SKILL_GROUPS
): SomaSkillCounts => {
  // User-facing totals follow the active catalog supplied by the signed marketplace or the
  // operational resource manifest. Internal runtime Skills stay out of the library count.
  const visibleSkillIds = new Set(
    groups.flatMap((group) => group.skillIds.map((id) => canonicalSomaSkillId(id)))
  )
  const installedIds = installedSkillIds(installedSkills)
  const uniqueInstalledIds = new Set(installedSkills.map(normalizedSkillIdentity))
  const installed = [...visibleSkillIds].filter((id) => installedIds.has(id)).length
  const personal = [...uniqueInstalledIds].filter(
    (id) => !visibleSkillIds.has(id) && !internalSkillIds.has(id)
  ).length
  const total = visibleSkillIds.size
  return {
    total,
    preinstalled: SOMA_PREINSTALLED_SKILL_ID_SET.size,
    packages: groups.length,
    installed,
    available: total - installed,
    personal,
    discoverable: total + personal,
    community: new Set(
      marketplaceSkills
        .map(({ id }) => canonicalSomaSkillId(id))
        .filter((id) => !visibleSkillIds.has(id))
    ).size
  }
}

/**
 * Counts only catalog entries the installer can resolve. Package manifests may include
 * preinstalled IDs that never appear in the catalog; treating those as missing would offer an
 * install action that cannot install anything.
 */
export const countMissingInstallableGroupSkills = (
  groupSkillIds: readonly string[],
  installableSkillIds: Iterable<string>,
  installedSkillIds: Iterable<string>
): number => {
  const installable = new Set(Array.from(installableSkillIds, canonicalSomaSkillId))
  const installed = new Set(Array.from(installedSkillIds, canonicalSomaSkillId))
  return groupSkillIds.reduce((missing, skillId) => {
    const id = canonicalSomaSkillId(skillId)
    return installable.has(id) && !installed.has(id) ? missing + 1 : missing
  }, 0)
}

import {
  findSomaSkillGroup,
  findSomaSkillGroupForSkillId,
  inferSomaSkillGroupId,
  presentSomaSkillGroupDomainId,
  SOMA_CLOUD_MARKETPLACE_SKILLS
} from './soma-skill-group-catalog'
import { isSomaQuarantinedSkill } from '../../../../shared/soma-skill-quarantine'
import { isSomaMarketplaceSkillExcluded } from '../../../../shared/soma-skill-curation'
import type { SkillMarketplaceEntry } from '../../../../shared/skill-marketplace'
import type { SomaMarketplaceSkill } from './soma-marketplace-catalog.types'

export type {
  SomaMarketplaceSkill,
  SomaMarketplaceSkillCatalog,
  SomaMarketplaceSkillDomainId,
  SomaMarketplaceTaxonomyDirection,
  SomaMarketplaceTaxonomyDomain,
  SomaMarketplaceTaxonomySubject
} from './soma-marketplace-catalog.types'

// `resources/cloud-skills/all-skills.json` is the only Skill inventory. Its generated projection
// carries the 482 Soma Cloud Skills; the 590 Soma-owned library Skills are rendered from the
// official presentation catalog. Nothing reads a separate local marketplace snapshot any more.
export const SOMA_DISCOVERABLE_MARKETPLACE_SKILLS: readonly SomaMarketplaceSkill[] =
  SOMA_CLOUD_MARKETPLACE_SKILLS.filter(
    (skill) => !isSomaQuarantinedSkill(skill.id) && !isSomaMarketplaceSkillExcluded(skill.id)
  )

// The signed remote catalog is the source of truth for availability and version. The generated
// catalog only contributes Soma's localized presentation and research taxonomy. A newly published
// Skill remains visible even before a desktop release refreshes that presentation layer.
const marketplaceEntrySignature = (entry: SkillMarketplaceEntry): string =>
  [entry.id, entry.version, entry.displayName, entry.summary, entry.category, entry.license].join(
    '\u0000'
  )

// A page remount or a background revalidation produces new arrays with the same content. Reuse
// the previous merged array when the content is unchanged so the Skill catalog keeps its identity
// and does not rebuild.
let cachedMarketplaceMerge:
  | {
      baseSkills: readonly SomaMarketplaceSkill[]
      signature: string
      merged: readonly SomaMarketplaceSkill[]
    }
  | undefined

export const mergeSomaMarketplaceSkills = (
  entries: readonly SkillMarketplaceEntry[],
  baseSkills: readonly SomaMarketplaceSkill[] = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS
): readonly SomaMarketplaceSkill[] => {
  const signature = entries.map(marketplaceEntrySignature).join('\u0001')
  if (
    cachedMarketplaceMerge &&
    cachedMarketplaceMerge.baseSkills === baseSkills &&
    cachedMarketplaceMerge.signature === signature
  ) {
    return cachedMarketplaceMerge.merged
  }
  const curated = new Map<string, SomaMarketplaceSkill>(
    baseSkills.map((skill) => [skill.id, skill])
  )
  const curatedByLegacyId = new Map(
    baseSkills.flatMap((skill) =>
      skill.legacyId ? [[skill.legacyId.toLocaleLowerCase(), skill] as const] : []
    )
  )
  const merged = new Map<string, SomaMarketplaceSkill>(baseSkills.map((skill) => [skill.id, skill]))
  const listed = new Set<string>()
  for (const entry of entries) {
    if (isSomaQuarantinedSkill(entry.id) || isSomaMarketplaceSkillExcluded(entry.id)) continue
    // A catalog that still publishes a retired ID is the same Skill, not a new one. Resolve it to
    // the canonical entry so the library never shows the legacy and renamed copies side by side.
    const current = curated.get(entry.id) ?? curatedByLegacyId.get(entry.id.toLocaleLowerCase())
    if (current) {
      listed.add(current.id)
      merged.set(current.id, {
        ...current,
        marketplaceId: entry.id,
        available: true,
        name: entry.displayName || current.name,
        description: entry.summary || current.description,
        englishName: entry.displayName || current.englishName,
        version: entry.version,
        license: entry.license || current.license
      })
      continue
    }

    // A Skill published after this desktop build must still enter the same research taxonomy.
    // Prefer its durable id, then its presentation text, and never create a catch-all
    // "other / pending" shelf that makes the library look unaudited.
    const group =
      findSomaSkillGroupForSkillId(entry.id) ??
      findSomaSkillGroup(
        inferSomaSkillGroupId(`${entry.id} ${entry.displayName} ${entry.summary} ${entry.category}`)
      )
    if (!group) continue
    merged.set(entry.id, {
      id: entry.id,
      marketplaceId: entry.id,
      available: true,
      name: entry.displayName,
      description: entry.summary,
      domainId: presentSomaSkillGroupDomainId(group),
      subjectId: group.id,
      subjectLabel: group.name,
      directionId: group.id,
      directionLabel: group.category,
      englishName: entry.displayName,
      tags: [group.name, group.category, entry.category, entry.id],
      requirements: [],
      output: '',
      version: entry.version,
      license: entry.license,
      snapshotId: '',
      groupId: group.id,
      groupName: group.name
    })
  }
  // The signed catalog is authoritative for availability, but only once it actually covers a
  // meaningful share of the packaged set. Counting the response length would let a catalog full of
  // unrelated new Skills hide every packaged Skill, so measure curated coverage instead.
  if (listed.size >= Math.max(1, Math.ceil(baseSkills.length / 2))) {
    for (const [id, skill] of merged) {
      if (listed.has(id) || skill.marketplaceId !== undefined) continue
      merged.set(id, { ...skill, available: false })
    }
  }
  const result = [...merged.values()]
  cachedMarketplaceMerge = { baseSkills, signature, merged: result }
  return result
}

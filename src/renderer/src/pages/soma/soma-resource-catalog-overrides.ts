import {
  somaResourceCatalogSchema,
  type SomaResourceCatalog,
  type SomaResourceDatabaseAccess,
  type SomaResourceSkillPresentation
} from '../../../../shared/soma-resource-catalog'
import { resolveDatabaseAccessPath } from '../../../../shared/soma-database-access'
import { SOMA_DATABASE_CONNECTOR_IDS } from '../../../../shared/soma-database-connector-map'

import { canonicalSomaSkillId } from './resource-catalog'
import {
  SOMA_DATABASE_SOURCE_DOMAINS,
  type SomaDatabaseSourceDomain
} from './soma-database-source-catalog'
import { SOMA_DATABASE_SOURCES, type SomaDatabaseSource } from './soma-database-sources.generated'
import {
  SOMA_LOCAL_SKILL_ID_SET,
  SOMA_PREINSTALLED_SKILL_ID_SET,
  SOMA_SKILL_GROUP_BY_ID,
  SOMA_SKILL_GROUPS,
  type SomaSkillGroupDefinition
} from './soma-skill-group-catalog'
import {
  buildSomaSkillUniverse,
  SOMA_SKILL_UNIVERSE,
  type SomaSkillUniverseEntry
} from './soma-skill-universe'

const parseCatalog = (value: unknown): SomaResourceCatalog | undefined => {
  if (value === undefined || value === null) return undefined
  const parsed = somaResourceCatalogSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

const normalizeSkillId = (value: string): string =>
  canonicalSomaSkillId(value.replace(/^imported-/iu, '').trim())

export const resolveSomaRetiredSkillIds = (value: unknown): ReadonlySet<string> => {
  const catalog = parseCatalog(value)
  return new Set(
    [...(catalog?.hiddenSkillIds ?? []), ...(catalog?.revokedSkillIds ?? [])].map((skillId) =>
      normalizeSkillId(skillId)
    )
  )
}

const EMPTY_SKILL_PRESENTATION_MAP: ReadonlyMap<string, SomaResourceSkillPresentation> = new Map()
const EMPTY_DATABASE_ACCESS_MAP: ReadonlyMap<string, SomaResourceDatabaseAccess> = new Map()

const countPreinstalledSkills = (skillIds: readonly string[]): number =>
  skillIds.filter((skillId) => SOMA_PREINSTALLED_SKILL_ID_SET.has(skillId.toLowerCase())).length

const presentSkillSourceCounts = (
  skillIds: readonly string[]
): Pick<SomaSkillGroupDefinition, 'local' | 'cloud' | 'preinstalled'> => {
  const local = skillIds.filter((skillId) =>
    SOMA_LOCAL_SKILL_ID_SET.has(skillId.toLowerCase())
  ).length
  return {
    local,
    cloud: skillIds.length - local,
    preinstalled: countPreinstalledSkills(skillIds)
  }
}

// Retirements apply to the bundled snapshot as well. Falling back to the packaged taxonomy must
// not resurrect a Skill the publisher has withdrawn.
const applyRetiredSkillIds = (
  groups: readonly SomaSkillGroupDefinition[],
  retired: ReadonlySet<string>
): readonly SomaSkillGroupDefinition[] => {
  if (retired.size === 0) return groups
  return groups.flatMap((group) => {
    const skillIds = group.skillIds.filter((skillId) => !retired.has(normalizeSkillId(skillId)))
    if (skillIds.length === group.skillIds.length) return [group]
    if (skillIds.length === 0) return []
    return [
      {
        ...group,
        skillIds,
        count: skillIds.length,
        ...presentSkillSourceCounts(skillIds)
      }
    ]
  })
}

// A published manifest replaces the bundled lists as a whole. This keeps removals and reordering
// deterministic; a partial merge would make stale bundled entries impossible to retire.
export const resolveSomaSkillGroups = (value: unknown): readonly SomaSkillGroupDefinition[] => {
  const catalog = parseCatalog(value)
  const retired = resolveSomaRetiredSkillIds(value)
  const fallback = applyRetiredSkillIds(SOMA_SKILL_GROUPS, retired)
  const groups = catalog?.skillGroups
  if (!groups || groups.length === 0) return fallback
  // A signed catalog from before the semantic-ID migration still uses the retired group taxonomy.
  // It must not override the packaged 36-group snapshot or every renamed Skill falls out of its
  // group. A genuinely new remote taxonomy that uses current IDs is still accepted below.
  const hasCurrentGroup = groups.some((group) =>
    SOMA_SKILL_GROUP_BY_ID.has(group.id.trim().toLowerCase())
  )
  const hasRetiredSkillId = groups.some((group) =>
    group.skillIds.some((skillId) => normalizeSkillId(skillId) !== skillId.trim().toLowerCase())
  )
  if (!hasCurrentGroup && hasRetiredSkillId) return fallback
  // Mixing packaged IDs with unknown IDs is a partial or transitional snapshot. Accepting it would
  // silently replace the packaged taxonomy with an incomplete shelf.
  const uniqueGroupIds = new Set(
    groups.map((group) => group.id.trim().toLowerCase()).filter(Boolean)
  )
  const currentGroupCount = [...uniqueGroupIds].filter((id) =>
    SOMA_SKILL_GROUP_BY_ID.has(id)
  ).length
  // A catalog that uses the packaged taxonomy must carry all of it. Accepting a response that
  // contains only one or two known groups would replace the 36-group library with a partial shelf.
  // Unknown groups are still allowed alongside the complete packaged set so a later release can
  // add a group without waiting for every client to update.
  if (currentGroupCount > 0 && currentGroupCount < SOMA_SKILL_GROUPS.length) return fallback
  if (currentGroupCount > 0) {
    const packagedSkillIds = new Set(
      SOMA_SKILL_GROUPS.flatMap((group) => group.skillIds.map(normalizeSkillId))
    )
    const publishedSkillIds = new Set(
      groups.flatMap((group) => group.skillIds.map(normalizeSkillId))
    )
    // Group ids alone cannot detect a response whose memberships were truncated. Keep a generous
    // floor so a few retirements are accepted while a skeleton catalog cannot hide the library.
    if (publishedSkillIds.size < Math.ceil(packagedSkillIds.size * 0.8)) return fallback
  }
  const seenGroups = new Set<string>()
  return groups.flatMap((group) => {
    const id = group.id.trim().toLowerCase()
    if (!id || seenGroups.has(id)) return []
    seenGroups.add(id)
    const skillIds = [
      ...new Set(
        group.skillIds
          .map((skillId) => skillId.trim())
          .map(normalizeSkillId)
          .filter((skillId) => Boolean(skillId) && !retired.has(skillId))
      )
    ]
    if (skillIds.length === 0) return []
    const sourceCounts = presentSkillSourceCounts(skillIds)
    return [
      {
        id,
        name: group.name,
        description: SOMA_SKILL_GROUP_BY_ID.get(id)?.description ?? '',
        category: group.category,
        count: skillIds.length,
        ...sourceCounts,
        skillIds
      }
    ]
  })
}

export const resolveSomaSkillPresentationMap = (
  value: unknown
): ReadonlyMap<string, SomaResourceSkillPresentation> => {
  const presentations = parseCatalog(value)?.skillPresentation
  if (!presentations || presentations.length === 0) return EMPTY_SKILL_PRESENTATION_MAP
  const byId = new Map<string, SomaResourceSkillPresentation>()
  for (const presentation of presentations) {
    const id = normalizeSkillId(presentation.id)
    if (id && !byId.has(id)) byId.set(id, presentation)
  }
  return byId
}

export const resolveSomaSkillUniverse = (value: unknown): readonly SomaSkillUniverseEntry[] => {
  const catalog = parseCatalog(value)
  if (!catalog) return SOMA_SKILL_UNIVERSE
  const groups = resolveSomaSkillGroups(value)
  const presentations = resolveSomaSkillPresentationMap(value)
  if (groups === SOMA_SKILL_GROUPS && presentations.size === 0) return SOMA_SKILL_UNIVERSE
  return buildSomaSkillUniverse(groups, presentations)
}

export const resolveSomaDatabaseDomains = (value: unknown): readonly SomaDatabaseSourceDomain[] => {
  const domains = parseCatalog(value)?.databaseDomains
  if (!domains || domains.length === 0) return SOMA_DATABASE_SOURCE_DOMAINS
  const seen = new Set<string>()
  return domains.flatMap((domain) => {
    const id = domain.id.trim().toLowerCase()
    if (!id || seen.has(id)) return []
    seen.add(id)
    const sourceCategoryIds = [
      ...new Set(domain.sourceCategoryIds.map((categoryId) => categoryId.trim()).filter(Boolean))
    ]
    if (sourceCategoryIds.length === 0) return []
    return [
      {
        id,
        sourceCategoryIds,
        zhLabel: domain.zhLabel,
        enLabel: domain.enLabel,
        zhDescription: domain.zhDescription,
        enDescription: domain.enDescription
      }
    ]
  })
}

export const resolveSomaDatabaseSources = (value: unknown): readonly SomaDatabaseSource[] => {
  const catalog = parseCatalog(value)
  const sources = catalog?.databases
  if (!sources || sources.length === 0) return SOMA_DATABASE_SOURCES
  const hidden = new Set(
    (catalog.hiddenDatabaseIds ?? []).map((databaseId) => databaseId.trim().toLocaleLowerCase())
  )
  const domains = resolveSomaDatabaseDomains(value)
  const visibleCategories = new Set(domains.flatMap((domain) => domain.sourceCategoryIds))
  return sources.filter(
    (source) => !hidden.has(source.id.toLocaleLowerCase()) && visibleCategories.has(source.category)
  )
}

export const resolveSomaDatabaseAccessMap = (
  value: unknown
): ReadonlyMap<string, SomaResourceDatabaseAccess> => {
  const access = parseCatalog(value)?.databaseAccess
  if (!access || access.length === 0) return EMPTY_DATABASE_ACCESS_MAP
  return new Map(access.map((entry) => [entry.databaseId.trim().toLowerCase(), entry] as const))
}

const containsCjk = (value: string): boolean => /[\u3400-\u9fff]/u.test(value)

// Access metadata is operational: an operator may correct a readiness state or official URL
// without shipping a new desktop build. Keep the audited source identity and descriptions local,
// and apply only the fields the publisher owns.
export const applySomaDatabaseAccess = (
  source: SomaDatabaseSource,
  access: SomaResourceDatabaseAccess | undefined,
  language: string
): SomaDatabaseSource => {
  const zh = language.toLowerCase().startsWith('zh')
  const publishedName = access?.name.trim() ?? ''
  const publishedDisplayName = publishedName
    ? zh || !containsCjk(publishedName)
      ? publishedName
      : source.englishName || publishedName
    : source.name
  const resolved = {
    ...source,
    name: publishedDisplayName,
    ...(access
      ? {
          accessState: access.accessState,
          readiness: access.readiness,
          ...(access.lastVerifiedAt ? { lastVerifiedAt: access.lastVerifiedAt } : {}),
          officialHome: access.officialHome,
          licenseTerms: access.license,
          authType: access.auth,
          capabilities: access.capabilities
        }
      : {})
  }
  return {
    ...resolved,
    accessPath: resolveDatabaseAccessPath({
      readiness: resolved.readiness,
      accessState: resolved.accessState,
      connectorIds: [SOMA_DATABASE_CONNECTOR_IDS[source.slug], access?.connectorId].filter(
        (value): value is string => Boolean(value)
      )
    }).path
  }
}

export const resolveSomaDatabaseSourcesWithAccess = (
  value: unknown,
  language: string
): readonly SomaDatabaseSource[] => {
  const accessById = resolveSomaDatabaseAccessMap(value)
  return resolveSomaDatabaseSources(value).map((source) =>
    applySomaDatabaseAccess(source, accessById.get(source.id.toLowerCase()), language)
  )
}

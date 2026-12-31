import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  SOMA_DATABASE_CONNECTOR_IDS,
  SOMA_DATABASE_CONNECTOR_LABELS
} from '../src/renderer/src/pages/soma/soma-database-connector-map.ts'
import { canonicalSomaSkillId } from '../src/renderer/src/pages/soma/resource-catalog.ts'
import { SOMA_PREINSTALLED_SKILL_ID_SET } from '../src/renderer/src/pages/soma/soma-skill-group-catalog.ts'
import {
  somaResourceCatalogSchema,
  type SomaResourceCatalog
} from '../src/shared/soma-resource-catalog.ts'

export type SomaResourceCatalogCheckResult = Readonly<{
  errors: readonly string[]
  warnings: readonly string[]
  summary: Readonly<{
    skillGroups: number
    skillIds: number
    skillPresentation: number
    databases: number
    databaseDomains: number
    databaseAccess: number
    connectorBackedDatabases: number
    unknownBundledSkillIds: number
  }>
}>

const compareMinimumVersion = (left: string, right: string): number | undefined => {
  const pattern =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u
  const a = pattern.exec(left.trim())
  const b = pattern.exec(right.trim())
  if (!a || !b) return undefined
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(a[index]) - Number(b[index])
    if (difference !== 0) return difference
  }
  const aPrerelease = a[4]
  const bPrerelease = b[4]
  if (aPrerelease === bPrerelease) return 0
  if (aPrerelease === undefined) return 1
  if (bPrerelease === undefined) return -1
  return aPrerelease.localeCompare(bPrerelease, 'en')
}

const duplicateValues = (values: readonly string[]): string[] => {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const value of values) {
    const normalized = value.trim().toLocaleLowerCase()
    if (!normalized) continue
    if (seen.has(normalized)) duplicates.add(normalized)
    seen.add(normalized)
  }
  return [...duplicates]
}

const readMarketplaceSkillIds = (value: unknown): ReadonlySet<string> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const entries = Array.isArray(record.skills)
    ? record.skills
    : Array.isArray(record.entries)
      ? record.entries
      : undefined
  if (!entries) return undefined
  const ids = new Set<string>()
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const id = (entry as Record<string, unknown>).id
    // The live marketplace can still publish a retired ID. Compare identities, not spellings.
    if (typeof id === 'string' && id.trim()) ids.add(canonicalSomaSkillId(id.trim()))
  }
  return ids
}

export const checkSomaResourceCatalog = (
  catalog: SomaResourceCatalog,
  options: { marketplaceSkillIds?: ReadonlySet<string> } = {}
): SomaResourceCatalogCheckResult => {
  const errors: string[] = []
  const warnings: string[] = []

  const skillGroups = catalog.skillGroups ?? []
  const databases = catalog.databases ?? []
  const databaseDomains = catalog.databaseDomains ?? []
  const skillPresentation = catalog.skillPresentation ?? []
  const databaseAccess = catalog.databaseAccess ?? []

  const groupIds = skillGroups.map((group) => group.id)
  for (const duplicate of duplicateValues(groupIds)) {
    errors.push(`Duplicate skill group id: ${duplicate}`)
  }
  for (const group of skillGroups) {
    for (const duplicate of duplicateValues(group.skillIds.map(canonicalSomaSkillId))) {
      errors.push(`Duplicate Skill "${duplicate}" inside group "${group.id}"`)
    }
  }

  if (catalog.schemaVersion === 2) {
    if (!catalog.minHostVersion) {
      errors.push('schemaVersion 2 requires minHostVersion of at least 2.0.0')
    } else {
      const comparison = compareMinimumVersion(catalog.minHostVersion, '2.0.0')
      if (comparison === undefined || comparison < 0) {
        errors.push(
          `schemaVersion 2 requires minHostVersion >= 2.0.0 (found ${catalog.minHostVersion})`
        )
      }
    }
    if (catalog.skillPresentation === undefined) {
      errors.push('schemaVersion 2 requires a complete skillPresentation snapshot')
    }
    if (catalog.databaseAccess === undefined) {
      errors.push('schemaVersion 2 requires a complete databaseAccess snapshot')
    }
  }

  const normalizedGroupSkillIds = [
    ...new Set(skillGroups.flatMap((group) => group.skillIds.map((id) => canonicalSomaSkillId(id))))
  ]
  const normalizedGroupSkillIdSet = new Set(normalizedGroupSkillIds)
  const groupIdsByNormalizedValue = new Set(groupIds.map((id) => id.toLocaleLowerCase()))
  const presentationIds = skillPresentation.map((skill) => canonicalSomaSkillId(skill.id))
  for (const duplicate of duplicateValues(presentationIds)) {
    errors.push(`Duplicate Skill presentation id: ${duplicate}`)
  }
  for (const skill of skillPresentation) {
    if (!groupIdsByNormalizedValue.has(skill.groupId.toLocaleLowerCase())) {
      errors.push(`Skill presentation "${skill.id}" references unknown group "${skill.groupId}"`)
    }
  }
  const knownBundledSkillIds = new Set(
    [...SOMA_PREINSTALLED_SKILL_ID_SET].map((id) => canonicalSomaSkillId(id))
  )
  const unknownBundledSkillIds = normalizedGroupSkillIds.filter(
    (id) => !knownBundledSkillIds.has(id)
  )

  if (options.marketplaceSkillIds) {
    const marketplaceSkillIds = new Set([...options.marketplaceSkillIds].map(canonicalSomaSkillId))
    const missing = unknownBundledSkillIds.filter((id) => !marketplaceSkillIds.has(id))
    for (const id of missing.slice(0, 50)) {
      errors.push(`Skill "${id}" is not present in the supplied signed marketplace`)
    }
    if (missing.length > 50) {
      errors.push(
        `... and ${missing.length - 50} more Skill references are missing from the marketplace`
      )
    }
  } else if (unknownBundledSkillIds.length > 0) {
    warnings.push(
      `${unknownBundledSkillIds.length} Skill references are not bundled with the desktop; they must exist in the signed Skill marketplace before users can install them.`
    )
  }

  for (const retiredId of [...(catalog.hiddenSkillIds ?? []), ...(catalog.revokedSkillIds ?? [])]) {
    if (!normalizedGroupSkillIdSet.has(canonicalSomaSkillId(retiredId))) {
      warnings.push(`Retired Skill "${retiredId}" is not present in any group of this snapshot`)
    }
  }

  const databaseIds = databases.map((database) => database.id)
  for (const duplicate of duplicateValues(databaseIds)) {
    errors.push(`Duplicate database id: ${duplicate}`)
  }
  const databaseSlugs = databases.map((database) => database.slug)
  for (const duplicate of duplicateValues(databaseSlugs)) {
    errors.push(`Duplicate database slug: ${duplicate}`)
  }
  for (const hiddenId of catalog.hiddenDatabaseIds ?? []) {
    if (!databaseIds.some((id) => id.toLocaleLowerCase() === hiddenId.toLocaleLowerCase())) {
      warnings.push(`Hidden database "${hiddenId}" is not present in this snapshot`)
    }
  }

  const domainIds = databaseDomains.map((domain) => domain.id)
  for (const duplicate of duplicateValues(domainIds)) {
    errors.push(`Duplicate database domain id: ${duplicate}`)
  }
  const coveredCategories = new Set(
    databaseDomains.flatMap((domain) => domain.sourceCategoryIds.map((id) => id.trim()))
  )
  const databaseCategories = new Set(databases.map((database) => database.category.trim()))
  for (const category of databaseCategories) {
    if (!coveredCategories.has(category)) {
      errors.push(`Database category "${category}" is not covered by any database domain`)
    }
  }
  for (const category of coveredCategories) {
    if (!databaseCategories.has(category)) {
      warnings.push(`Database domain category "${category}" matches no database entry`)
    }
  }

  const databaseSlugSet = new Set(databaseSlugs)
  const databaseIdsByNormalizedValue = new Set(
    databaseIds.map((databaseId) => databaseId.toLocaleLowerCase())
  )
  const accessDatabaseIds = databaseAccess.map((entry) => entry.databaseId)
  for (const duplicate of duplicateValues(accessDatabaseIds)) {
    errors.push(`Duplicate database access id: ${duplicate}`)
  }
  for (const entry of databaseAccess) {
    if (!databaseIdsByNormalizedValue.has(entry.databaseId.toLocaleLowerCase())) {
      errors.push(`Database access "${entry.databaseId}" references an unknown database`)
    }
    if (entry.connectorId && !SOMA_DATABASE_CONNECTOR_LABELS[entry.connectorId]) {
      errors.push(
        `Database access "${entry.databaseId}" references unknown connector "${entry.connectorId}"`
      )
    }
  }
  if (catalog.databaseAccess !== undefined) {
    const coveredDatabaseIds = new Set(
      accessDatabaseIds.map((databaseId) => databaseId.toLocaleLowerCase())
    )
    for (const databaseId of databaseIds) {
      if (!coveredDatabaseIds.has(databaseId.toLocaleLowerCase())) {
        errors.push(`Database "${databaseId}" is missing from the databaseAccess snapshot`)
      }
    }
  }
  // A legacy v1 catalog may legitimately omit the database snapshot entirely. The connector map
  // describes bundled implementations, so it can only be checked against a snapshot that supplied
  // database records. When records are present, every mapped slug must still exist.
  if (catalog.databases !== undefined) {
    for (const slug of Object.keys(SOMA_DATABASE_CONNECTOR_IDS)) {
      if (!databaseSlugSet.has(slug)) {
        errors.push(`Connector map references unknown database slug: ${slug}`)
      }
      const connectorId = SOMA_DATABASE_CONNECTOR_IDS[slug]
      if (!SOMA_DATABASE_CONNECTOR_LABELS[connectorId]) {
        errors.push(`Connector "${connectorId}" has no display label`)
      }
    }
  }

  return {
    errors,
    warnings,
    summary: {
      skillGroups: skillGroups.length,
      skillIds: normalizedGroupSkillIds.length,
      skillPresentation: skillPresentation.length,
      databases: databases.length,
      databaseDomains: databaseDomains.length,
      databaseAccess: databaseAccess.length,
      connectorBackedDatabases: databases.filter(
        (database) => SOMA_DATABASE_CONNECTOR_IDS[database.slug]
      ).length,
      unknownBundledSkillIds: unknownBundledSkillIds.length
    }
  }
}

const main = (): void => {
  const args = process.argv.slice(2)
  const marketplaceIndex = args.indexOf('--marketplace')
  const marketplacePath = marketplaceIndex >= 0 ? args[marketplaceIndex + 1] : undefined
  const catalogPath = args.find(
    (arg, index) => !arg.startsWith('-') && index !== marketplaceIndex + 1
  )
  const target = resolve(catalogPath ?? 'out/soma-resource-catalog.json')
  const parsed = somaResourceCatalogSchema.safeParse(JSON.parse(readFileSync(target, 'utf8')))
  if (!parsed.success) {
    console.error(`[soma-resource-catalog] ${target} does not match the catalog schema`)
    for (const issue of parsed.error.issues.slice(0, 20)) {
      console.error(`  ${issue.path.join('.') || '<root>'}: ${issue.message}`)
    }
    process.exitCode = 1
    return
  }

  const marketplaceSkillIds = marketplacePath
    ? readMarketplaceSkillIds(JSON.parse(readFileSync(resolve(marketplacePath), 'utf8')))
    : undefined
  if (marketplacePath && !marketplaceSkillIds) {
    console.error(`[soma-resource-catalog] ${marketplacePath} has no skills/entries array`)
    process.exitCode = 1
    return
  }

  const result = checkSomaResourceCatalog(parsed.data, {
    ...(marketplaceSkillIds ? { marketplaceSkillIds } : {})
  })
  console.log(
    `[soma-resource-catalog] ${target}: ${result.summary.skillGroups} groups, ` +
      `${result.summary.skillIds} Skills, ${result.summary.skillPresentation} presented Skills, ` +
      `${result.summary.databases} databases, ${result.summary.databaseDomains} domains, ` +
      `${result.summary.databaseAccess} access records, ` +
      `${result.summary.connectorBackedDatabases} connector-backed`
  )
  for (const warning of result.warnings) console.warn(`[warn] ${warning}`)
  for (const error of result.errors) console.error(`[error] ${error}`)
  if (result.errors.length > 0) process.exitCode = 1
}

if (process.argv[1]?.replaceAll('\\\\', '/').endsWith('check-soma-resource-catalog.mts')) {
  main()
}

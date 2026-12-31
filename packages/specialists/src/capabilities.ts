import type { SpecialistView } from './contracts'

// One authoritative capability resolution for Skills, Connectors, and curated data sources. Every
// runtime entry point (Main, Notebook host Skills, delegated Attempts, the renderer composer) calls
// this module instead of rebuilding its own catalog or matching ids by hand.

export type SpecialistCapabilitySkill = {
  id: string
  frameworkName: string
  displayName?: string
  // Omitted by callers that only project installed entries; treated as available.
  available?: boolean
  // Additional durable aliases (for example a Marketplace catalog id) that address the same Skill.
  aliases?: readonly string[]
}

export type SpecialistCapabilityConnector = {
  id: string
  name: string
  displayName?: string
  available?: boolean
  aliases?: readonly string[]
}

export type SpecialistCapabilityDatabase = {
  id: string
  name?: string
  // The installed Connector that actually reaches this source, when one exists.
  connectorId?: string
}

export type SpecialistCapabilityCatalog = {
  skills: readonly SpecialistCapabilitySkill[]
  // Omit to skip Connector availability checks; a supplied catalog reports unknown grants.
  connectors?: readonly SpecialistCapabilityConnector[]
  // Omit to skip data-source availability checks.
  databases?: readonly SpecialistCapabilityDatabase[]
}

export type SpecialistCapabilityIssueCode =
  | 'skill-missing'
  | 'skill-unavailable'
  | 'connector-missing'
  | 'connector-unavailable'
  | 'database-missing'
  | 'database-connector-missing'

export type SpecialistCapabilityIssue = {
  code: SpecialistCapabilityIssueCode
  resource: 'skill' | 'connector' | 'database'
  // The durable reference exactly as the profile stores it.
  id: string
  // The Connector a data source needs but the profile does not grant.
  connectorId?: string
}

export type SpecialistCapabilityResolution = {
  kind: 'main' | 'specialist'
  skillIds: string[]
  frameworkNames: string[]
  missingSkillIds: string[]
  connectorIds: string[]
  connectorNames: string[]
  missingConnectorIds: string[]
  databaseIds: string[]
  databaseConnectorIds: string[]
  missingDatabaseIds: string[]
  issues: SpecialistCapabilityIssue[]
}

export type EffectiveSpecialistSkills =
  | { kind: 'main' }
  | { kind: 'unavailable'; reason: string }
  | {
      kind: 'specialist'
      skillIds: string[]
      frameworkNames: string[]
      missingSkillIds: string[]
    }

const INSTALLED_SKILL_PREFIX = /^imported-/u

// Installing a bundled Skill writes a copy whose id is `imported-<name>` while packages and cloud
// catalog records may address the same Skill by its bundle name. Both spellings are one identity.
export const specialistResourceAliases = (value: string): string[] => {
  const trimmed = value.trim()
  if (!trimmed) return []
  const bare = trimmed.replace(INSTALLED_SKILL_PREFIX, '')
  return bare === trimmed ? [trimmed] : [trimmed, bare]
}

// True when a durable reference and any candidate key resolve to one identity. Used by Settings
// rows so a persisted `depmap` and an installed `imported-depmap` render as the same resource.
export const specialistResourceMatches = (
  reference: string,
  candidates: readonly (string | undefined)[]
): boolean => {
  const references = specialistResourceAliases(reference).map((alias) =>
    alias.toLocaleLowerCase('en-US')
  )
  return candidates.some((candidate) =>
    candidate
      ? specialistResourceAliases(candidate).some((alias) =>
          references.includes(alias.toLocaleLowerCase('en-US'))
        )
      : false
  )
}

const indexKeys = (values: readonly (string | undefined)[]): string[] => {
  const keys: string[] = []
  for (const value of values) {
    if (!value) continue
    for (const alias of specialistResourceAliases(value)) {
      const key = alias.toLocaleLowerCase('en-US')
      if (!keys.includes(key)) keys.push(key)
    }
  }
  return keys
}

const createIndex = <T>(
  entries: readonly T[],
  keys: (entry: T) => readonly (string | undefined)[]
): Map<string, T> => {
  const index = new Map<string, T>()
  for (const entry of entries) {
    for (const key of indexKeys(keys(entry))) {
      if (!index.has(key)) index.set(key, entry)
    }
  }
  return index
}

const lookup = <T>(index: ReadonlyMap<string, T>, reference: string): T | undefined => {
  for (const alias of specialistResourceAliases(reference)) {
    const found = index.get(alias.toLocaleLowerCase('en-US'))
    if (found !== undefined) return found
  }
  return undefined
}

const unique = (values: readonly string[]): string[] => [...new Set(values)]

type SpecialistCapabilityPolicy = Pick<
  SpecialistView,
  'capabilityMode' | 'fullAccess' | 'selectedCapabilities'
> & { databaseIds?: readonly string[] }

export const resolveSpecialistCapabilities = (
  specialist: SpecialistCapabilityPolicy | undefined,
  catalog: SpecialistCapabilityCatalog
): SpecialistCapabilityResolution => {
  if (specialist === undefined) {
    return {
      kind: 'main',
      skillIds: [],
      frameworkNames: [],
      missingSkillIds: [],
      connectorIds: [],
      connectorNames: [],
      missingConnectorIds: [],
      databaseIds: [],
      databaseConnectorIds: [],
      missingDatabaseIds: [],
      issues: []
    }
  }

  const skillIndex = createIndex(catalog.skills, (skill) => [
    skill.id,
    skill.frameworkName,
    ...(skill.aliases ?? [])
  ])
  const selected = specialist.capabilityMode === 'selected'
  const requestedSkillIds = selected
    ? specialist.selectedCapabilities.skillIds
    : catalog.skills
        .filter(
          (skill) =>
            !specialist.fullAccess.excludedSkillIds.some(
              (excluded) => lookup(skillIndex, excluded) === skill
            )
        )
        .map((skill) => skill.id)
  // In Full mode the requested set is derived from the catalog itself, so exclusions are the only
  // durable references that can dangle. A dangling exclusion has no effect and is not a defect.
  const missingSkillIds: string[] = []
  const issues: SpecialistCapabilityIssue[] = []
  const skills: SpecialistCapabilitySkill[] = []
  for (const reference of requestedSkillIds) {
    const skill = lookup(skillIndex, reference)
    if (skill === undefined) {
      if (selected) {
        missingSkillIds.push(reference)
        issues.push({ code: 'skill-missing', resource: 'skill', id: reference })
      }
      continue
    }
    if (skill.available === false) {
      issues.push({ code: 'skill-unavailable', resource: 'skill', id: skill.id })
      continue
    }
    if (!skills.includes(skill)) skills.push(skill)
  }

  const connectorCatalog = catalog.connectors
  const connectorIndex =
    connectorCatalog === undefined
      ? undefined
      : createIndex(connectorCatalog, (connector) => [
          connector.id,
          connector.name,
          ...(connector.aliases ?? [])
        ])
  const requestedConnectorIds =
    connectorIndex === undefined
      ? []
      : selected
        ? specialist.selectedCapabilities.connectorIds
        : connectorCatalog!
            .filter(
              (connector) =>
                !specialist.fullAccess.excludedConnectorIds.some(
                  (excluded) => lookup(connectorIndex, excluded) === connector
                )
            )
            .map((connector) => connector.id)
  const missingConnectorIds: string[] = []
  const connectors: SpecialistCapabilityConnector[] = []
  if (connectorIndex !== undefined) {
    for (const reference of requestedConnectorIds) {
      const connector = lookup(connectorIndex, reference)
      if (connector === undefined) {
        if (selected) {
          missingConnectorIds.push(reference)
          issues.push({ code: 'connector-missing', resource: 'connector', id: reference })
        }
        continue
      }
      if (connector.available === false) {
        issues.push({ code: 'connector-unavailable', resource: 'connector', id: connector.id })
        continue
      }
      if (!connectors.includes(connector)) connectors.push(connector)
    }
  }

  const databaseIndex =
    catalog.databases === undefined
      ? undefined
      : createIndex(catalog.databases, (database) => [database.id, database.name])
  const requestedDatabaseIds = specialist.databaseIds ?? []
  const missingDatabaseIds: string[] = []
  const databases: SpecialistCapabilityDatabase[] = []
  if (databaseIndex !== undefined) {
    for (const reference of requestedDatabaseIds) {
      const database = lookup(databaseIndex, reference)
      if (database === undefined) {
        missingDatabaseIds.push(reference)
        issues.push({ code: 'database-missing', resource: 'database', id: reference })
        continue
      }
      if (!databases.includes(database)) databases.push(database)
    }
  }

  const connectorIdentities = new Set(
    connectors.flatMap((connector) =>
      indexKeys([connector.id, connector.name, ...(connector.aliases ?? [])])
    )
  )
  const databaseConnectorIds = unique(
    databases
      .map((database) => database.connectorId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  )
  if (connectorIndex !== undefined) {
    for (const connectorId of databaseConnectorIds) {
      if (indexKeys([connectorId]).some((key) => connectorIdentities.has(key))) continue
      issues.push({
        code: 'database-connector-missing',
        resource: 'database',
        id: connectorId,
        connectorId
      })
    }
  }

  return {
    kind: 'specialist',
    skillIds: skills.map((skill) => skill.id),
    frameworkNames: skills.map((skill) => skill.frameworkName),
    missingSkillIds,
    connectorIds: connectors.map((connector) => connector.id),
    connectorNames: connectors.map((connector) => connector.name),
    missingConnectorIds,
    databaseIds: databases.map((database) => database.id),
    databaseConnectorIds,
    missingDatabaseIds,
    issues
  }
}

// Compatibility projection for callers that only need the Skill scope. It is a view over the one
// resolver above, not a second implementation.
export const resolveEffectiveSpecialistSkills = (
  specialist:
    Pick<SpecialistView, 'capabilityMode' | 'fullAccess' | 'selectedCapabilities'> | undefined,
  catalog: readonly SpecialistCapabilitySkill[]
): EffectiveSpecialistSkills => {
  if (specialist === undefined) return { kind: 'main' }
  const resolved = resolveSpecialistCapabilities(specialist, { skills: catalog })
  return {
    kind: 'specialist',
    skillIds: resolved.skillIds,
    frameworkNames: resolved.frameworkNames,
    missingSkillIds: resolved.missingSkillIds
  }
}

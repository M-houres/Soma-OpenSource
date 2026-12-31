import { createLogger } from '@aipoch/diagnostics/node'
import { CONNECTOR_CATALOG } from '../connectors/catalog'
import { SOMA_DATABASE_SOURCES } from '../../shared/soma-database-catalog'
import { SOMA_DATABASE_CONNECTOR_IDS } from '../../shared/soma-database-connector-map'
import { resolveDatabaseAccessPath } from '../../shared/soma-database-access'
import type { SomaResourceEntry, SomaResourceStatus } from './recommendation-service'
import allSkillsDocument from '../../../resources/cloud-skills/all-skills.json'
import specialistSeedDocument from '../../../resources/specialists/seed-catalog.json'
import curatedDocument from '../../../resources/soma-recommendations/curated.json'

type SkillIndexEntry = {
  id: string
  name: string
  description: string
  groupId?: string
  group?: string
  category?: string
  preinstalled?: boolean
}

type SpecialistSeedEntry = {
  id: string
  display_name?: string
  summary?: string
  preinstall?: boolean
}

type CuratedCandidate = {
  id: string
  type: SomaResourceEntry['type']
  scenarios: readonly string[]
  priority?: number
  requires?: readonly string[]
  statusHint?: string
}

const skillIndex = allSkillsDocument as unknown as { skills: readonly SkillIndexEntry[] }
const specialistSeed = specialistSeedDocument as unknown as {
  specialists: readonly SpecialistSeedEntry[]
}
const curatedCandidates = (
  curatedDocument as unknown as { candidates: readonly CuratedCandidate[] }
).candidates

const log = createLogger('resource-catalog')

// Curated intent phrases and priorities are static, so resolve them once instead of rebuilding the
// table on every catalog read. A curated id that no longer exists is a generation bug: surface it
// and keep serving the catalog without that override.
const curatedOverrides: ReadonlyMap<string, CuratedCandidate> = (() => {
  const catalogTypes = new Map<string, SomaResourceEntry['type']>()
  for (const skill of skillIndex.skills) catalogTypes.set(skill.id, 'skill')
  for (const connector of CONNECTOR_CATALOG) catalogTypes.set(connector.id, 'connector')
  for (const database of SOMA_DATABASE_SOURCES) catalogTypes.set(database.id, 'database')
  for (const expert of specialistSeed.specialists) catalogTypes.set(expert.id, 'expert')

  const overrides = new Map<string, CuratedCandidate>()
  for (const candidate of curatedCandidates) {
    const catalogType = catalogTypes.get(candidate.id)
    if (catalogType !== candidate.type) {
      log.warn('curated resource does not resolve in the bundled catalog', {
        id: candidate.id,
        curatedType: candidate.type,
        catalogType: catalogType ?? null
      })
      continue
    }
    overrides.set(candidate.id, candidate)
  }
  return overrides
})()

const mergeUnique = (base: readonly string[] | undefined, extra: readonly string[]): string[] => [
  ...new Set([...(base ?? []), ...extra])
]

const applyCuratedOverride = (entry: SomaResourceEntry): SomaResourceEntry => {
  const curated = curatedOverrides.get(entry.id)
  if (!curated) return entry
  const requires = mergeUnique(entry.requires, curated.requires ?? [])
  const statusHint =
    entry.status === 'installed' || entry.status === 'connected'
      ? entry.statusHint
      : (entry.statusHint ?? curated.statusHint)
  return {
    ...entry,
    scenarios: mergeUnique(entry.scenarios, curated.scenarios),
    ...(curated.priority !== undefined ? { priority: curated.priority } : {}),
    ...(requires.length > 0 ? { requires } : {}),
    ...(statusHint ? { statusHint } : {})
  }
}

export type BundledResourceStatusContext = {
  installedNames?: ReadonlySet<string>
  enabledSkillNames?: ReadonlySet<string>
  connectedConnectorIds?: ReadonlySet<string>
}

const connectedFromInstalledNames = (names: ReadonlySet<string>): Set<string> =>
  new Set(
    [...names].filter((name) => name.startsWith('mcp-')).map((name) => name.slice('mcp-'.length))
  )

const databaseStatus = (input: {
  readiness: string
  accessState: string
  connectorIds: readonly string[]
  connected: ReadonlySet<string>
}): SomaResourceStatus => {
  const access = resolveDatabaseAccessPath(input)
  if (access.path === 'connector') {
    return input.connectorIds.some((id) => input.connected.has(id)) ? 'connected' : 'not_connected'
  }
  if (access.path === 'application') return 'needs_application'
  if (access.path === 'paid') return 'paid'
  if (access.path === 'browser') return 'not_connected'
  return 'directory_only'
}

export const buildBundledResourceCatalog = (
  context: BundledResourceStatusContext = {}
): SomaResourceEntry[] => {
  const installedNames = context.installedNames ?? new Set<string>()
  const connected = context.connectedConnectorIds ?? connectedFromInstalledNames(installedNames)

  const skills: SomaResourceEntry[] = skillIndex.skills.map((skill) => {
    const installed = installedNames.has(skill.id) || installedNames.has(skill.name)
    const enabled =
      context.enabledSkillNames === undefined ||
      context.enabledSkillNames.has(skill.id) ||
      context.enabledSkillNames.has(skill.name)
    return {
      id: skill.id,
      type: 'skill',
      name: skill.name,
      description: skill.description,
      status: installed ? 'installed' : 'not_installed',
      scenarios: [skill.group, skill.category].filter((value): value is string => Boolean(value)),
      ...(installed && !enabled
        ? { statusHint: 'Installed but not enabled for the current Session.' }
        : {}),
      ...(skill.preinstalled ? { priority: 100, preinstalled: true } : {})
    }
  })

  const connectors: SomaResourceEntry[] = CONNECTOR_CATALOG.map((connector) => ({
    id: connector.id,
    type: 'connector',
    name: connector.displayName,
    description: connector.description,
    status: connected.has(connector.id) ? 'connected' : 'not_connected',
    scenarios: [connector.useWhen, ...(connector.sources ?? [])]
  }))

  const databases: SomaResourceEntry[] = SOMA_DATABASE_SOURCES.map((database) => {
    const connectorIds = SOMA_DATABASE_CONNECTOR_IDS[database.slug]
      ? [SOMA_DATABASE_CONNECTOR_IDS[database.slug]!]
      : []
    const access = resolveDatabaseAccessPath({
      readiness: database.readiness,
      accessState: database.accessState,
      connectorIds
    })
    return {
      id: database.id,
      type: 'database',
      name: database.name,
      description: database.summary,
      status: databaseStatus({
        readiness: database.readiness,
        accessState: database.accessState,
        connectorIds,
        connected
      }),
      scenarios: [database.categoryLabel, database.resourceType, ...database.tags.slice(0, 8)],
      requires: connectorIds,
      accessPath: access.path,
      ...(database.priority === 'P0'
        ? { priority: 100 }
        : database.priority === 'P1'
          ? { priority: 50 }
          : {})
    }
  })

  const experts: SomaResourceEntry[] = specialistSeed.specialists.map((expert) => ({
    id: expert.id,
    type: 'expert',
    name: expert.display_name ?? expert.id,
    description: expert.summary ?? '',
    status: expert.preinstall ? 'installed' : 'not_installed',
    ...(expert.preinstall ? { priority: 100, preinstalled: true } : {})
  }))

  return [...skills, ...connectors, ...databases, ...experts].map(applyCuratedOverride)
}

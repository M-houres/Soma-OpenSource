import {
  resolveSpecialistCapabilities,
  specialistResourceAliases,
  type SpecialistCapabilityCatalog,
  type SpecialistCapabilityConnector,
  type SpecialistCapabilityResolution,
  type SpecialistCapabilityDatabase,
  type SpecialistCapabilitySkill,
  type SpecialistView
} from '@aipoch/specialists'
import { SOMA_DATABASE_SOURCES } from '../../shared/soma-database-catalog'
import { SOMA_DATABASE_CONNECTOR_IDS } from '../../shared/soma-database-connector-map'
import { somaSkillIdAliases } from '../../shared/soma-skill-aliases'
import { filterSpecialistConnectorSkills } from '../../shared/specialist'
import { projectConnectorsFromStored } from '../connectors/read-model'
import type { StoredConnectors } from '../settings/types'

// Main-process adapter over the one capability contract in @aipoch/specialists. It owns the
// settings projection (skills, Connectors, curated data sources) and the Connector-skill names that
// become part of a Specialist's runtime whitelist. Callers never rebuild this catalog themselves.

export type SpecialistResourceSettings = {
  listSpecialistSkillCatalog(options?: { bundledOnly?: boolean }): Promise<
    Array<{
      id: string
      frameworkName: string
      displayName: string
      source: string
      mainEnabled: boolean
      available: boolean
      versionRange?: string
    }>
  >
  getConnectors(): Promise<StoredConnectors | undefined>
  provisionedConnectorSkillNames(): Promise<string[]>
}

export type SpecialistCapabilityCatalogProjection = {
  catalog: SpecialistCapabilityCatalog
  // Custom Connector UUID -> immutable public name. Profiles may persist either spelling.
  publicConnectorNameByLocalId: ReadonlyMap<string, string>
}

const databaseCatalog = (): SpecialistCapabilityDatabase[] =>
  SOMA_DATABASE_SOURCES.map((source) => ({
    id: source.id,
    name: source.name,
    ...(SOMA_DATABASE_CONNECTOR_IDS[source.slug]
      ? { connectorId: SOMA_DATABASE_CONNECTOR_IDS[source.slug] }
      : {})
  }))

export const projectSpecialistCapabilityCatalog = async (
  settings: Pick<SpecialistResourceSettings, 'listSpecialistSkillCatalog' | 'getConnectors'>
): Promise<SpecialistCapabilityCatalogProjection> => {
  const [skillEntries, storedConnectors] = await Promise.all([
    settings.listSpecialistSkillCatalog(),
    settings.getConnectors().catch(() => undefined)
  ])
  const skills: SpecialistCapabilitySkill[] = skillEntries.map((skill) => ({
    id: skill.id,
    frameworkName: skill.frameworkName,
    displayName: skill.displayName,
    available: skill.available,
    aliases: somaSkillIdAliases(skill.id)
  }))
  if (storedConnectors === undefined) {
    // A damaged Connector store must not turn every selected Connector into "missing".
    return {
      catalog: { skills, databases: databaseCatalog() },
      publicConnectorNameByLocalId: new Map()
    }
  }
  const connectorReadModel = projectConnectorsFromStored(storedConnectors)
  const publicConnectorNameByLocalId = new Map(
    connectorReadModel
      .filter((connector) => connector.source === 'custom')
      .map((connector) => [connector.id, connector.name] as const)
  )
  const projectedConnectors: SpecialistCapabilityConnector[] = connectorReadModel.map(
    (connector) => ({
      id: connector.id,
      name: connector.name,
      displayName: connector.displayName,
      // Disabled, unauthenticated, unreachable, or credential-incomplete Connectors cannot
      // satisfy a Specialist's declared capability set.
      available: connector.mainEnabled && connector.availability === 'available',
      ...(connector.source === 'custom' ? { aliases: [connector.name] } : {})
    })
  )
  return {
    catalog: { skills, connectors: projectedConnectors, databases: databaseCatalog() },
    publicConnectorNameByLocalId
  }
}

export type SpecialistRuntimeCapabilities = {
  resolution: SpecialistCapabilityResolution
  // `mcp-<id>` Skill names the agent may discover, filtered to this Specialist's Connector grants.
  connectorSkillNames: string[]
}

const normalizedProfile = (
  profile: SpecialistView,
  publicConnectorNameByLocalId: ReadonlyMap<string, string>
): SpecialistView => {
  const publicName = (id: string): string => publicConnectorNameByLocalId.get(id) ?? id
  return {
    ...profile,
    fullAccess: {
      ...profile.fullAccess,
      excludedConnectorIds: profile.fullAccess.excludedConnectorIds.map(publicName)
    },
    selectedCapabilities: {
      ...profile.selectedCapabilities,
      connectorIds: profile.selectedCapabilities.connectorIds.map(publicName)
    }
  }
}

export const resolveSpecialistRuntimeCapabilities = async (
  settings: SpecialistResourceSettings,
  profile: SpecialistView
): Promise<SpecialistRuntimeCapabilities> => {
  const projection = await projectSpecialistCapabilityCatalog(settings)
  const normalized = normalizedProfile(profile, projection.publicConnectorNameByLocalId)
  const resolution = resolveSpecialistCapabilities(normalized, projection.catalog)
  const provisioned = await settings.provisionedConnectorSkillNames().catch(() => [])

  // With a damaged Connector store the catalog omits Connectors; fall back to the profile-only
  // filter so a Specialist still runs with the Connectors it explicitly owns.
  if (projection.catalog.connectors === undefined) {
    return {
      resolution,
      connectorSkillNames: filterSpecialistConnectorSkills(provisioned, normalized)
    }
  }

  const allowed = new Set(
    [...resolution.connectorIds, ...resolution.connectorNames].flatMap((value) =>
      specialistResourceAliases(value).map((alias) => alias.toLocaleLowerCase('en-US'))
    )
  )
  const connectorSkillNames = provisioned.filter((name) =>
    allowed.has(name.replace(/^mcp-/u, '').toLocaleLowerCase('en-US'))
  )
  return { resolution, connectorSkillNames }
}

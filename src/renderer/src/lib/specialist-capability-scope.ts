import {
  resolveEffectiveSpecialistSkills,
  resolveSpecialistCapabilities,
  type EffectiveSpecialistSkills,
  type SpecialistCapabilityCatalog,
  type SpecialistCapabilityResolution,
  type SpecialistView
} from '@aipoch/specialists'
import type { ConnectorView, CustomServerView, SkillView } from '../../../shared/settings'
import { SOMA_DATABASE_SOURCES } from '../../../shared/soma-database-sources.generated'
import { SOMA_DATABASE_CONNECTOR_IDS } from '../../../shared/soma-database-connector-map'
import { somaSkillIdAliases } from '../../../shared/soma-skill-aliases'

// Renderer projection of the same resource catalog the main process uses. It intentionally has no
// matching rules of its own: ids, aliases, and missing-dependency reporting come from
// @aipoch/specialists so the composer and Settings cannot disagree about an Expert's scope.

export type RendererCapabilitySources = {
  skills: readonly SkillView[]
  connectors?: readonly ConnectorView[]
  customServers?: readonly CustomServerView[]
}

export const rendererSpecialistCapabilityCatalog = ({
  skills,
  connectors,
  customServers
}: RendererCapabilitySources): SpecialistCapabilityCatalog => ({
  skills: skills.map((skill) => ({
    id: skill.id,
    frameworkName: skill.name,
    displayName: skill.displayName,
    available: skill.available !== false,
    aliases: somaSkillIdAliases(skill.id)
  })),
  ...(connectors === undefined
    ? {}
    : {
        connectors: [
          ...connectors.map((connector) => ({
            id: connector.id,
            name: connector.name,
            displayName: connector.displayName,
            available: connector.enabled
          })),
          ...(customServers ?? []).map((server) => ({
            id: server.id,
            name: server.name,
            displayName: server.displayName,
            available: server.availability === undefined,
            aliases: [server.name]
          }))
        ]
      }),
  databases: SOMA_DATABASE_SOURCES.map((source) => ({
    id: source.id,
    name: source.name,
    ...(SOMA_DATABASE_CONNECTOR_IDS[source.slug]
      ? { connectorId: SOMA_DATABASE_CONNECTOR_IDS[source.slug] }
      : {})
  }))
})

export const resolveRendererSpecialistSkills = (
  specialist:
    Pick<SpecialistView, 'capabilityMode' | 'fullAccess' | 'selectedCapabilities'> | undefined,
  sources: Pick<RendererCapabilitySources, 'skills'>
): EffectiveSpecialistSkills =>
  resolveEffectiveSpecialistSkills(
    specialist,
    rendererSpecialistCapabilityCatalog({ skills: sources.skills }).skills
  )

export const resolveRendererSpecialistCapabilities = (
  specialist: Pick<SpecialistView, 'capabilityMode' | 'fullAccess' | 'selectedCapabilities'> & {
    databaseIds?: readonly string[]
  },
  sources: RendererCapabilitySources
): SpecialistCapabilityResolution =>
  resolveSpecialistCapabilities(specialist, rendererSpecialistCapabilityCatalog(sources))

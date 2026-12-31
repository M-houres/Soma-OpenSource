import {
  groupSomaDatabaseSources,
  type SomaDatabaseSourceDomain
} from './soma-database-source-catalog'
import type { SomaDatabaseSource } from './soma-database-sources.generated'
import type { SomaConnectorCatalogItem } from './soma-connector-catalog'

export type SomaResourceLibraryGroup =
  | {
      id: string
      kind: 'connector'
      label: string
      items: SomaConnectorCatalogItem[]
    }
  | {
      id: string
      kind: 'database'
      label: string
      description: string
      items: SomaDatabaseSource[]
    }

export const buildSomaResourceLibraryGroups = ({
  connectorCatalog,
  databaseCatalog,
  databaseDomains,
  language,
  researchConnectorsLabel,
  customConnectorsLabel
}: {
  connectorCatalog: readonly SomaConnectorCatalogItem[]
  databaseCatalog: readonly SomaDatabaseSource[]
  databaseDomains?: readonly SomaDatabaseSourceDomain[]
  language: string
  researchConnectorsLabel: string
  customConnectorsLabel: string
}): SomaResourceLibraryGroup[] => {
  const builtinConnectors = connectorCatalog.filter((item) => item.kind === 'builtin')
  const customConnectors = connectorCatalog.filter((item) => item.kind === 'custom-mcp')
  const groups: SomaResourceLibraryGroup[] = []

  // Research connectors are the access layer and stay at the top of the databases page so a
  // reader can configure access before browsing the individual database sections.
  if (builtinConnectors.length > 0) {
    groups.push({
      id: 'connector:core',
      kind: 'connector',
      label: researchConnectorsLabel,
      items: builtinConnectors
    })
  }
  for (const section of groupSomaDatabaseSources(databaseCatalog, language, databaseDomains)) {
    groups.push({
      id: `database:${section.id}`,
      kind: 'database',
      label: section.label,
      description: section.description,
      items: section.items
    })
  }
  if (customConnectors.length > 0) {
    groups.push({
      id: 'connector:custom',
      kind: 'connector',
      label: customConnectorsLabel,
      items: customConnectors
    })
  }
  return groups
}

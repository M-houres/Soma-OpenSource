import type { ConnectorView, CustomServerView } from '../../../../shared/settings'

import {
  groupSomaConnectors,
  matchesSomaConnector,
  presentConnectorDescription,
  presentConnectorDomainId,
  presentConnectorName,
  presentConnectorPath,
  somaConnectorPathLabel,
  type SomaResourcePath,
  type SomaResourceSection
} from './resource-catalog'

export type SomaConnectorCatalogItem =
  | { kind: 'builtin'; key: string; connector: ConnectorView }
  | { kind: 'custom-mcp'; key: string; server: CustomServerView }

export type SomaConnectorCatalogOptions = {
  query?: string
  enabledOnly?: boolean
}

const normalize = (value: string): string => value.trim().toLocaleLowerCase()

const matchesCustomServer = (query: string, server: CustomServerView): boolean => {
  const terms = normalize(query).split(/\s+/u).filter(Boolean)
  if (terms.length === 0) return true
  const haystack = normalize(
    [
      server.id,
      server.name,
      server.displayName,
      server.description ?? '',
      server.transport,
      server.command ?? '',
      server.url ?? '',
      ...(server.args ?? []),
      ...(server.headerNames ?? []),
      ...(server.environmentNames ?? [])
    ].join(' ')
  )
  return terms.every((term) => haystack.includes(term))
}

export const isCustomServerConfiguredEnabled = (server: CustomServerView): boolean =>
  server.enabled

export const isCustomServerRunnable = (server: CustomServerView): boolean =>
  server.enabled && server.availability === undefined && server.checking !== true

export const isSomaConnectorCatalogItemConfiguredEnabled = (
  item: SomaConnectorCatalogItem
): boolean =>
  item.kind === 'builtin'
    ? item.connector.enabled
    : isCustomServerConfiguredEnabled(item.server)

export const isSomaConnectorCatalogItemRunnable = (
  item: SomaConnectorCatalogItem
): boolean =>
  item.kind === 'builtin'
    ? item.connector.enabled
    : isCustomServerRunnable(item.server)

export const connectorCatalogKey = (item: SomaConnectorCatalogItem): string => item.key

export const buildSomaConnectorCatalog = (
  connectors: readonly ConnectorView[],
  customServers: readonly CustomServerView[],
  options: SomaConnectorCatalogOptions = {}
): SomaConnectorCatalogItem[] => {
  const builtinItems = connectors
    .filter(
      (connector) =>
        (!options.enabledOnly || connector.enabled) &&
        matchesSomaConnector(options.query ?? '', connector)
    )
    .map(
      (connector): SomaConnectorCatalogItem => ({
        kind: 'builtin',
        key: `builtin:${connector.id}`,
        connector
      })
    )
  const customItems = customServers
    .filter(
      (server) =>
        (!options.enabledOnly || isCustomServerConfiguredEnabled(server)) &&
        matchesCustomServer(options.query ?? '', server)
    )
    .map(
      (server): SomaConnectorCatalogItem => ({
        kind: 'custom-mcp',
        key: `custom-mcp:${server.id}`,
        server
      })
    )
  return [...builtinItems, ...customItems]
}

export const presentSomaConnectorCatalogName = (item: SomaConnectorCatalogItem): string =>
  item.kind === 'builtin'
    ? presentConnectorName(item.connector)
    : item.server.displayName || item.server.name

export const presentSomaConnectorCatalogDescription = (
  item: SomaConnectorCatalogItem
): string =>
  item.kind === 'builtin'
    ? presentConnectorDescription(item.connector)
    : item.server.description ?? '由你添加的 MCP 服务；实际可用性取决于当前运行环境与认证状态。'

export const presentSomaConnectorCatalogDomainId = (item: SomaConnectorCatalogItem): string =>
  item.kind === 'builtin' ? presentConnectorDomainId(item.connector) : 'custom-mcp'

export const presentSomaConnectorCatalogPath = (
  item: SomaConnectorCatalogItem
): SomaResourcePath =>
  item.kind === 'builtin'
    ? presentConnectorPath(item.connector)
    : {
        domainId: 'custom-mcp',
        domainLabel: '自定义连接器',
        subjectId: 'mcp',
        subjectLabel: 'MCP 服务',
        directionId: 'custom-mcp',
        directionLabel: '用户添加'
      }

export const somaConnectorCatalogPathLabel = (item: SomaConnectorCatalogItem): string =>
  item.kind === 'builtin'
    ? somaConnectorPathLabel(item.connector)
    : `自定义连接器 · MCP 服务 · ${item.server.transport}`

export const groupSomaConnectorCatalog = (
  items: readonly SomaConnectorCatalogItem[]
): SomaResourceSection<SomaConnectorCatalogItem>[] => {
  const builtinItems = items.filter(
    (item): item is Extract<SomaConnectorCatalogItem, { kind: 'builtin' }> =>
      item.kind === 'builtin'
  )
  const customItems = items.filter(
    (item): item is Extract<SomaConnectorCatalogItem, { kind: 'custom-mcp' }> =>
      item.kind === 'custom-mcp'
  )
  const builtinSections: SomaResourceSection<SomaConnectorCatalogItem>[] =
    groupSomaConnectors(builtinItems.map((item) => item.connector)).map((section) => ({
      ...section,
      groups: section.groups.map((group) => ({
        ...group,
        items: group.items.map(
          (connector): SomaConnectorCatalogItem => ({
            kind: 'builtin',
            key: `builtin:${connector.id}`,
            connector
          })
        ),
        directions: group.directions.map((direction) => ({
          ...direction,
          items: direction.items.map(
            (connector): SomaConnectorCatalogItem => ({
              kind: 'builtin',
              key: `builtin:${connector.id}`,
              connector
            })
          )
        }))
      }))
    }))

  if (customItems.length === 0) return builtinSections

  return [
    ...builtinSections,
    {
      id: 'custom-mcp',
      label: '自定义连接器',
      description: '由你添加的 MCP 服务；不归入内置学科分类，启停状态单独管理。',
      groups: [
        {
          id: 'custom-mcp',
          label: 'MCP 服务',
          description: '用户自行添加的连接器',
          items: customItems,
          directions: [
            {
              id: 'custom-mcp',
              label: '用户添加',
              items: customItems
            }
          ]
        }
      ]
    }
  ]
}

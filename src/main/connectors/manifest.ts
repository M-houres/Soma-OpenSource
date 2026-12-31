import type { ToolDescriptor } from '@aipoch/connector-core'

import { CONNECTOR_CATALOG } from './catalog'
import { getConnectorTools } from './registry'
import { canonicalJson, connectorSchemaDigest, contentVersion, digestBytes } from './schema-hash'

type CatalogEntry = (typeof CONNECTOR_CATALOG)[number]

export type ConnectorAuthentication =
  | Readonly<{ kind: 'none'; credentialIds: readonly string[] }>
  | Readonly<{ kind: 'api-key'; credentialIds: readonly string[] }>

export type ConnectorManifestEntry = Readonly<{
  id: string
  version: string
  adapter: 'builtin'
  toolSchemaHash: string
  authentication: ConnectorAuthentication
  defaultPermissions: Readonly<{
    mode: 'allow'
    toolOverrides: readonly []
  }>
  compatibility: Readonly<{
    host: 'soma'
    minVersion: string
    maxVersion: string | null
    protocolVersion: 1
  }>
  health: 'healthy' | 'degraded'
  revocation: null
  toolIds: readonly string[]
}>

export type ConnectorManifest = Readonly<{
  schemaVersion: 1
  revision: string
  connectors: readonly ConnectorManifestEntry[]
}>

const credentialIdsFor = (connector: CatalogEntry, tools: readonly ToolDescriptor[]): string[] => {
  const ids = new Set<string>()
  if (connector.requiresNcbi) ids.add('ncbi')
  for (const tool of tools) {
    for (const key of tool.credentialKeys ?? []) ids.add(key)
    if (tool.optionalCredential) ids.add(tool.optionalCredential.id)
    if (tool.requiredCredential) ids.add(tool.requiredCredential)
  }
  return [...ids].sort()
}

const buildEntry = (
  connector: CatalogEntry,
  tools: readonly ToolDescriptor[]
): ConnectorManifestEntry => {
  const toolSchemaHash = connectorSchemaDigest(tools)
  const credentialIds = credentialIdsFor(connector, tools)
  return Object.freeze({
    id: connector.id,
    version: contentVersion(toolSchemaHash),
    adapter: 'builtin' as const,
    toolSchemaHash,
    authentication: Object.freeze({
      kind: credentialIds.length === 0 ? ('none' as const) : ('api-key' as const),
      credentialIds: Object.freeze(credentialIds)
    }),
    defaultPermissions: Object.freeze({
      mode: 'allow' as const,
      toolOverrides: Object.freeze([] as const)
    }),
    compatibility: Object.freeze({
      host: 'soma' as const,
      minVersion: '1.0.0',
      maxVersion: null,
      protocolVersion: 1 as const
    }),
    health: tools.length > 0 ? ('healthy' as const) : ('degraded' as const),
    revocation: null,
    toolIds: Object.freeze(tools.map((tool) => tool.id).sort())
  })
}

// The manifest is generated from the implementations that this build can actually execute. A
// remote catalog may update metadata, but it can never replace this local schema identity.
export const buildConnectorManifest = (
  catalog: readonly CatalogEntry[] = CONNECTOR_CATALOG,
  toolsFor: (id: string) => readonly ToolDescriptor[] = getConnectorTools
): ConnectorManifest => {
  const connectors = catalog
    .map((connector) => buildEntry(connector, toolsFor(connector.id)))
    .sort((left, right) => left.id.localeCompare(right.id))
  return Object.freeze({
    schemaVersion: 1 as const,
    revision: digestBytes(canonicalJson(connectors)),
    connectors: Object.freeze(connectors)
  })
}

let cachedManifest: ConnectorManifest | undefined
let cachedManifestById: ReadonlyMap<string, ConnectorManifestEntry> | undefined

// Computing the manifest compiles every bundled connector schema. Keep that work off the startup
// path; supply-chain checks are the first consumer and may legitimately run after the app is ready.
export const getConnectorCatalogManifest = (): ConnectorManifest => {
  cachedManifest ??= buildConnectorManifest()
  return cachedManifest
}

export const getConnectorManifestById = (): ReadonlyMap<string, ConnectorManifestEntry> => {
  cachedManifestById ??= new Map(
    getConnectorCatalogManifest().connectors.map((connector) => [connector.id, connector])
  )
  return cachedManifestById
}

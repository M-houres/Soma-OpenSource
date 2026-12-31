import { describe, expect, it } from 'vitest'

import { CONNECTOR_CATALOG } from './catalog'
import {
  getConnectorCatalogManifest,
  getConnectorManifestById,
  buildConnectorManifest
} from './manifest'
import { getConnectorTools } from './registry'
import { canonicalJson, connectorSchemaDigest, contentVersion } from './schema-hash'

describe('Connector supply-chain manifest', () => {
  it('describes every compiled Connector and nothing else', () => {
    expect(getConnectorCatalogManifest().connectors).toHaveLength(37)
    expect(getConnectorCatalogManifest().connectors.map((entry) => entry.id)).toEqual(
      CONNECTOR_CATALOG.map((entry) => entry.id).sort()
    )
    expect(getConnectorCatalogManifest().revision).toMatch(/^[a-f0-9]{64}$/u)
    expect(new Set(getConnectorCatalogManifest().connectors.map((entry) => entry.id)).size).toBe(37)
  })

  it('uses the same content-addressed identity as project resource locks', () => {
    for (const connector of CONNECTOR_CATALOG) {
      const manifest = getConnectorManifestById().get(connector.id)!
      const digest = connectorSchemaDigest(getConnectorTools(connector.id))
      expect(manifest.toolSchemaHash).toBe(digest)
      expect(manifest.version).toBe(contentVersion(digest))
      expect(manifest.adapter).toBe('builtin')
      expect(manifest.health).toBe('healthy')
      expect(manifest.revocation).toBeNull()
    }
  })

  it('publishes Soma 1.0.0 compatibility for every compiled Connector', () => {
    expect(getConnectorCatalogManifest().connectors).toHaveLength(37)
    for (const connector of getConnectorCatalogManifest().connectors) {
      expect(connector.compatibility).toEqual({
        host: 'soma',
        minVersion: '1.0.0',
        maxVersion: null,
        protocolVersion: 1
      })
      expect(connector.toolIds.length).toBeGreaterThan(0)
    }
  })

  it('keeps object-key order out of the digest while detecting real schema changes', () => {
    const first = connectorSchemaDigest(getConnectorTools('pubmed'))
    const reordered = buildConnectorManifest(CONNECTOR_CATALOG, (id) =>
      getConnectorTools(id).map((tool) =>
        tool.connector === 'pubmed'
          ? { ...tool, input: Object.fromEntries(Object.entries(tool.input).reverse()) }
          : tool
      )
    )
    expect(reordered.connectors.find((entry) => entry.id === 'pubmed')?.toolSchemaHash).toBe(first)

    const changed = buildConnectorManifest(CONNECTOR_CATALOG, (id) =>
      getConnectorTools(id).map((tool) =>
        tool.connector === 'pubmed' ? { ...tool, description: `${tool.description} changed` } : tool
      )
    )
    expect(changed.connectors.find((entry) => entry.id === 'pubmed')?.toolSchemaHash).not.toBe(
      first
    )
  })

  it('records credential requirements without exposing secret values', () => {
    const pubmed = getConnectorManifestById().get('pubmed')!
    expect(pubmed.authentication.kind).toBe('api-key')
    expect(pubmed.authentication.credentialIds).toContain('ncbi')
    expect(JSON.stringify(pubmed)).not.toMatch(/api[_-]?key\s*[:=]\s*[A-Za-z0-9]/iu)

    const molecule = getConnectorManifestById().get('molecule')!
    expect(molecule.authentication).toEqual({ kind: 'none', credentialIds: [] })
    expect(molecule.toolIds).toContain('preview_molecule')
  })

  it('canonicalizes nested JSON deterministically', () => {
    expect(canonicalJson({ b: [{ z: 1, a: 2 }], a: true })).toBe('{"a":true,"b":[{"a":2,"z":1}]}')
  })
})

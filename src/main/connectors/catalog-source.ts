import { OFFICIAL_MARKETPLACE_TRUST, type MarketplaceTrust } from '../skill-marketplace/protocol'

export type ConnectorCatalogChannel = 'stable' | 'canary'

export type ConnectorCatalogSource = Readonly<{
  baseUrl: string
  channel: ConnectorCatalogChannel
  trust: MarketplaceTrust
}>

export const OFFICIAL_CONNECTOR_CATALOG_SOURCE: ConnectorCatalogSource = {
  baseUrl: 'https://soma.restin.top/connector-catalog/v1/stable/',
  channel: 'stable',
  trust: OFFICIAL_MARKETPLACE_TRUST
}

const httpsBase = (value: string): string => {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error('Soma Connector catalog source must be a credential-free HTTPS URL')
  return url.href.endsWith('/') ? url.href : `${url.href}/`
}

export const resolveConnectorCatalogSource = (
  environment: NodeJS.ProcessEnv = process.env
): ConnectorCatalogSource => {
  const baseUrl = environment.SOMA_CONNECTOR_CATALOG_BASE_URL?.trim()
  const keyId = environment.SOMA_CONNECTOR_CATALOG_KEY_ID?.trim()
  const publicKey = environment.SOMA_CONNECTOR_CATALOG_PUBLIC_KEY?.trim()
  const configured = [baseUrl, keyId, publicKey].filter(Boolean)
  if (configured.length === 0) return OFFICIAL_CONNECTOR_CATALOG_SOURCE
  if (configured.length !== 3)
    throw new Error('Soma Connector catalog source configuration is incomplete')
  const resolved = httpsBase(baseUrl!)
  const configuredChannel = environment.SOMA_CONNECTOR_CATALOG_CHANNEL?.trim()
  const channel: ConnectorCatalogChannel =
    configuredChannel === 'canary' || configuredChannel === 'stable'
      ? configuredChannel
      : /\/canary\/$/u.test(resolved)
        ? 'canary'
        : 'stable'
  return {
    baseUrl: resolved,
    channel,
    trust: { keyId: keyId!, publicKey: publicKey! }
  }
}

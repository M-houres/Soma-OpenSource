import { normalizeNetworkHostname } from './notebook-network'
import type { TrustedPrivateDestination } from './notebook-network-settings'

export type ProviderNetworkAuthority = Readonly<{
  hostname: string
  port: number
  protocol: 'http' | 'https'
}>

const isIpLiteralHostname = (hostname: string): boolean =>
  hostname.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)

// Provider share rules are deliberately authority-only. Paths, credentials, queries and fragments
// are never persisted in Notebook network settings.
export const providerNetworkAuthority = (
  value: string | URL
): ProviderNetworkAuthority | undefined => {
  let url: URL
  try {
    url = value instanceof URL ? value : new URL(value)
  } catch {
    return undefined
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !url.hostname ||
    url.port === '0' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return undefined
  }
  const hostname = normalizeNetworkHostname(url.hostname)
  if (!hostname) return undefined
  return Object.freeze({
    hostname,
    port: url.port ? Number(url.port) : url.protocol === 'http:' ? 80 : 443,
    protocol: url.protocol.slice(0, -1) as 'http' | 'https'
  })
}

export const providerNetworkDestination = (
  value: string
): TrustedPrivateDestination | undefined => {
  const authority = providerNetworkAuthority(value)
  if (
    !authority ||
    authority.protocol !== 'http' ||
    isIpLiteralHostname(authority.hostname) ||
    authority.hostname === 'localhost' ||
    authority.hostname.endsWith('.localhost')
  ) {
    return undefined
  }
  return Object.freeze({
    ...authority,
    sharedWithAgent: true as const,
    approvedAddresses: []
  })
}

export const providerNetworkDestinationMatches = (
  value: string | URL,
  rule: Pick<TrustedPrivateDestination, 'hostname' | 'port' | 'protocol'>
): boolean => {
  let url: URL
  try {
    url = value instanceof URL ? value : new URL(value)
  } catch {
    return false
  }
  if (url.username || url.password) return false
  const authority = providerNetworkAuthority(url.origin)
  return Boolean(
    authority &&
    authority.protocol === (rule.protocol ?? 'https') &&
    authority.hostname === normalizeNetworkHostname(rule.hostname) &&
    authority.port === rule.port
  )
}

export const providerNetworkDestinationIsTrusted = (
  value: string,
  rules: readonly TrustedPrivateDestination[]
): boolean =>
  rules.some(
    (rule) =>
      rule.sharedWithAgent === true &&
      rule.protocol === 'http' &&
      rule.approvedAddresses.length === 0 &&
      providerNetworkDestinationMatches(value, rule)
  )

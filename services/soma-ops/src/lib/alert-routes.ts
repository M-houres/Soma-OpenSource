import { PRIVATE_HOST_PATTERN } from './safe-url.js'

const MULTI_LABEL_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'com.cn',
  'net.cn',
  'org.cn',
  'com.au',
  'co.jp',
  'co.kr'
])

export interface OpsAlertRoute {
  id: string
  url: string
  host: string
}

export function registrableDomain(hostname: string): string {
  const labels = hostname.toLowerCase().split('.').filter(Boolean)
  if (labels.length <= 2) return labels.join('.')
  const lastTwo = labels.slice(-2).join('.')
  if (MULTI_LABEL_SUFFIXES.has(lastTwo)) return labels.slice(-3).join('.')
  return lastTwo
}

export function parseAlertRoute(id: string, rawUrl: string): OpsAlertRoute {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error(`Alert route "${id}" has an invalid URL.`)
  }
  if (url.protocol !== 'https:') throw new Error(`Alert route "${id}" must use https://.`)
  if (url.username || url.password) {
    throw new Error(`Alert route "${id}" must not embed credentials.`)
  }
  if (PRIVATE_HOST_PATTERN.test(url.hostname)) {
    throw new Error(`Alert route "${id}" must not target a loopback or private host.`)
  }
  return { id, url: url.toString(), host: url.hostname }
}

export function parseIndependentAlertRoutes(
  primaryUrl: string,
  secondaryUrl: string
): [OpsAlertRoute, OpsAlertRoute] {
  const primary = parseAlertRoute('primary', primaryUrl)
  const secondary = parseAlertRoute('secondary', secondaryUrl)
  if (registrableDomain(primary.host) === registrableDomain(secondary.host)) {
    throw new Error('Alert routes must use two independent registrable domains.')
  }
  return [primary, secondary]
}

import { basename, extname } from 'node:path'

import {
  SOMA_RESEARCH_BROWSER_SOURCES,
  type SomaResearchBrowserSource
} from '../../shared/soma-research-browser'

const SAFE_DOWNLOAD_EXTENSIONS = new Set([
  '.7z',
  '.bz2',
  '.csv',
  '.dta',
  '.gz',
  '.htm',
  '.html',
  '.json',
  '.jsonl',
  '.parquet',
  '.pdf',
  '.rda',
  '.rds',
  '.sas7bdat',
  '.sav',
  '.tar',
  '.tgz',
  '.tsv',
  '.txt',
  '.xls',
  '.xlsx',
  '.xml',
  '.xz',
  '.zip',
  '.xpt'
])

const FORBIDDEN_DOWNLOAD_EXTENSIONS = new Set([
  '.bat',
  '.cmd',
  '.com',
  '.cpl',
  '.dll',
  '.exe',
  '.hta',
  '.jar',
  '.js',
  '.jse',
  '.lnk',
  '.msi',
  '.msp',
  '.ps1',
  '.scr',
  '.vbe',
  '.vbs',
  '.wsf'
])

const normalizeHost = (host: string): string => host.trim().toLowerCase().replace(/\.$/u, '')

const hostMatches = (hostname: string, allowedHost: string): boolean => {
  const host = normalizeHost(hostname)
  const allowed = normalizeHost(allowedHost)
  return host === allowed || host.endsWith(`.${allowed}`)
}

const assertAllowedUrlShape = (url: URL): void => {
  if (url.protocol !== 'https:') {
    throw new Error('Research Browser only opens HTTPS URLs.')
  }
  if (url.username || url.password) {
    throw new Error('Research Browser URLs cannot contain embedded credentials.')
  }
  if (url.port && url.port !== '443') {
    throw new Error('Research Browser only permits HTTPS port 443.')
  }
}

export const resolveResearchBrowserUrl = (
  source: SomaResearchBrowserSource,
  target?: string
): string => {
  const url = new URL(target?.trim() || source.entryUrl, source.entryUrl)
  assertAllowedUrlShape(url)
  if (!source.allowedHosts.some((allowed) => hostMatches(url.hostname, allowed))) {
    throw new Error(
      `${source.name} is restricted to ${source.allowedHosts.join(', ')}; received ${url.hostname}.`
    )
  }
  return url.toString()
}

export const isResearchBrowserSubresourceAllowed = (target: string): boolean => {
  let url: URL
  try {
    url = new URL(target)
  } catch {
    return false
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:') return true
  if (url.protocol !== 'https:' || url.username || url.password) return false
  if (url.port && url.port !== '443') return false
  return true
}

export const isResearchBrowserNavigationAllowed = (target: string): boolean => {
  let url: URL
  try {
    url = new URL(target)
  } catch {
    return false
  }
  try {
    assertAllowedUrlShape(url)
  } catch {
    return false
  }
  return SOMA_RESEARCH_BROWSER_SOURCES.some((source) =>
    source.allowedHosts.some((allowed) => hostMatches(url.hostname, allowed))
  )
}

export const assertSafeResearchBrowserFilename = (filename: string): string => {
  const safe = basename(filename)
    .replace(/[\u0000-\u001f\u007f]/gu, '')
    .replace(/[<>:"/\\|?*]/gu, '_')
    .trim()
  if (!safe || safe === '.' || safe === '..') {
    throw new Error('The download did not provide a usable filename.')
  }
  if (safe.length > 180) {
    throw new Error('The download filename is too long.')
  }
  const lower = safe.toLowerCase()
  const extension = extname(lower)
  if (FORBIDDEN_DOWNLOAD_EXTENSIONS.has(extension) || !SAFE_DOWNLOAD_EXTENSIONS.has(extension)) {
    throw new Error(
      `Research Browser does not save ${extension || 'extensionless'} downloads. Save supported data files only.`
    )
  }
  return safe
}

export const boundedInteger = (
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number
): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(maximum, Math.max(minimum, Math.trunc(value)))
}

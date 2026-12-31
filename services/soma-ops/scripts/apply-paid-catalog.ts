import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { INITIAL_CREDIT_CATALOG } from '../src/catalog/initial-credit-catalog.js'

const DEFAULT_BASE_URL = 'https://soma.restin.top'
const PAID_CATALOG_VERSION = '2026-12-07-four-tier'

interface AdminPackage {
  id: string
  code: string
  name: string
  description: string | null
  priceCents: number
  points: number
  isActive: boolean
  sortOrder: number
  metadata: Record<string, unknown>
}

interface RunOptions {
  baseUrl: string
  token: string
  apply: boolean
  fetchImpl?: typeof fetch
}

interface ItemResult {
  code: string
  action: 'unchanged' | 'would-create' | 'would-update' | 'created' | 'updated'
  id?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']'
  if (isRecord(value)) {
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + stableJson(value[key]))
        .join(',') +
      '}'
    )
  }
  return JSON.stringify(value)
}

async function requestJson(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit
): Promise<{ status: number; body: unknown }> {
  const response = await fetchImpl(url, init)
  const text = await response.text()
  let body: unknown = null
  if (text.length > 0) {
    try {
      body = JSON.parse(text)
    } catch {
      body = text
    }
  }
  if (!response.ok) {
    throw new Error('HTTP ' + response.status + ' for ' + url + ': ' + JSON.stringify(body))
  }
  return { status: response.status, body }
}

function desiredPackage(item: (typeof INITIAL_CREDIT_CATALOG)[number]): {
  code: string
  name: string
  description: string
  priceCents: number
  points: number
  isActive: true
  sortOrder: number
  metadata: Record<string, unknown>
} {
  return {
    code: item.code,
    name: item.name,
    description: item.description,
    priceCents: item.priceCents,
    points: item.points,
    isActive: true,
    sortOrder: item.sortOrder,
    metadata: {
      ...item.metadata,
      catalogVersion: PAID_CATALOG_VERSION,
      source: 'paid-ga-activation',
      paidSalesEnabled: true
    }
  }
}

function matches(existing: AdminPackage, desired: ReturnType<typeof desiredPackage>): boolean {
  return (
    existing.code === desired.code &&
    existing.name === desired.name &&
    existing.description === desired.description &&
    existing.priceCents === desired.priceCents &&
    existing.points === desired.points &&
    existing.isActive === true &&
    existing.sortOrder === desired.sortOrder &&
    stableJson(existing.metadata ?? {}) === stableJson(desired.metadata)
  )
}

export async function applyPaidCatalog(options: RunOptions): Promise<{
  ok: boolean
  mode: 'dry-run' | 'apply'
  baseUrl: string
  catalogVersion: string
  items: ItemResult[]
}> {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = options.baseUrl.replace(/\/+$/u, '')
  const headers = { authorization: 'Bearer ' + options.token, 'content-type': 'application/json' }

  const listing = await requestJson(fetchImpl, baseUrl + '/v1/admin/credit-packages', { headers })
  if (!isRecord(listing.body) || !Array.isArray(listing.body.items)) {
    throw new Error('Admin package response does not contain an items array.')
  }
  const current = new Map<string, AdminPackage>()
  for (const item of listing.body.items) {
    if (isRecord(item) && typeof item.code === 'string')
      current.set(item.code, item as unknown as AdminPackage)
  }

  const items: ItemResult[] = []
  for (const item of INITIAL_CREDIT_CATALOG) {
    const desired = desiredPackage(item)
    const existing = current.get(item.code)
    if (existing && matches(existing, desired)) {
      items.push({ code: item.code, action: 'unchanged', id: existing.id })
      continue
    }
    if (!options.apply) {
      items.push({
        code: item.code,
        action: existing ? 'would-update' : 'would-create',
        id: existing?.id
      })
      continue
    }
    const idempotency = { 'idempotency-key': 'paid-catalog-' + item.code + '-' + randomUUID() }
    if (existing) {
      const response = await requestJson(
        fetchImpl,
        baseUrl + '/v1/admin/credit-packages/' + existing.id,
        {
          method: 'PATCH',
          headers: { ...headers, ...idempotency },
          body: JSON.stringify(desired)
        }
      )
      const packageValue =
        isRecord(response.body) && isRecord(response.body.package) ? response.body.package : null
      if (!packageValue || packageValue.code !== item.code) {
        throw new Error('Package update verification failed for ' + item.code + '.')
      }
      items.push({ code: item.code, action: 'updated', id: existing.id })
    } else {
      const response = await requestJson(fetchImpl, baseUrl + '/v1/admin/credit-packages', {
        method: 'POST',
        headers: { ...headers, ...idempotency },
        body: JSON.stringify(desired)
      })
      const packageValue =
        isRecord(response.body) && isRecord(response.body.package) ? response.body.package : null
      if (!packageValue || packageValue.code !== item.code) {
        throw new Error('Package create verification failed for ' + item.code + '.')
      }
      items.push({ code: item.code, action: 'created', id: String(packageValue.id) })
    }
  }

  return {
    ok: true,
    mode: options.apply ? 'apply' : 'dry-run',
    baseUrl,
    catalogVersion: PAID_CATALOG_VERSION,
    items
  }
}

function argumentValue(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null
if (invokedPath === import.meta.url) {
  const argv = process.argv.slice(2)
  const token = process.env.SOMA_ADMIN_TOKEN?.trim()
  if (!token) throw new Error('SOMA_ADMIN_TOKEN is required.')
  const result = await applyPaidCatalog({
    baseUrl: argumentValue(argv, '--base-url') ?? DEFAULT_BASE_URL,
    token,
    apply: argv.includes('--apply')
  })
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
}

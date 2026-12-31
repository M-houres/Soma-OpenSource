import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DEFAULT_OUTPUT = resolve(REPO_ROOT, 'website', 'data', 'ops-public-cases.json')
// Tests and rehearsals can redirect the snapshot; production writes the checked-in path.
const OUTPUT = process.env.SOMA_OPS_CASES_OUTPUT?.trim()
  ? resolve(process.cwd(), process.env.SOMA_OPS_CASES_OUTPUT.trim())
  : DEFAULT_OUTPUT
const checkOnly = process.argv.includes('--check')
const operationsBase = (process.env.SOMA_OPS_URL?.trim() || 'https://soma.restin.top').replace(
  /\/+$/u,
  ''
)

const fail = (message) => {
  throw new Error(`[ops-public-cases] ${message}`)
}

const requiredString = (value, field, caseId = 'unknown') => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(`case ${caseId} is missing ${field}`)
  }
  return value
}

const normalizeItem = (value) => {
  if (!value || typeof value !== 'object') fail('catalog contains a non-object item')
  const caseId = requiredString(value.caseId, 'caseId')
  if (value.listingStatus !== 'published' || value.isActive !== true) {
    fail(`case ${caseId} is not published and active`)
  }
  if (!Number.isInteger(value.priceCents) || value.priceCents < 0) {
    fail(`case ${caseId} has an invalid priceCents`)
  }
  if (value.accessType !== 'free' && value.accessType !== 'paid') {
    fail(`case ${caseId} has an invalid accessType`)
  }
  if (value.accessType === 'free' && value.priceCents !== 0) {
    fail(`case ${caseId} is free but has a non-zero price`)
  }
  const metadata = value.metadata && typeof value.metadata === 'object' ? value.metadata : {}
  return {
    id: requiredString(value.id, 'id', caseId),
    sku: requiredString(value.sku, 'sku', caseId),
    caseId,
    slug: requiredString(value.slug, 'slug', caseId),
    title: requiredString(value.title, 'title', caseId),
    summary: requiredString(value.summary, 'summary', caseId),
    description: requiredString(value.description, 'description', caseId),
    accessType: value.accessType,
    priceCents: value.priceCents,
    currency: requiredString(value.currency, 'currency', caseId),
    version: requiredString(value.version, 'version', caseId),
    coverUrl: typeof value.coverUrl === 'string' ? value.coverUrl : null,
    listingStatus: 'published',
    publishedAt: typeof value.publishedAt === 'string' ? value.publishedAt : null,
    sortOrder: Number.isInteger(value.sortOrder) ? value.sortOrder : 0,
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : null,
    metadata: {
      domain: typeof metadata.domain === 'string' ? metadata.domain : null,
      domainTags: Array.isArray(metadata.domainTags)
        ? metadata.domainTags.filter((tag) => typeof tag === 'string')
        : []
    }
  }
}

const response = await fetch(`${operationsBase}/v1/catalog/cases`, {
  headers: { accept: 'application/json' },
  redirect: 'error',
  signal: AbortSignal.timeout(30_000)
})
let caseStoreHidden = false
if (!response.ok) {
  let body = null
  try {
    body = await response.json()
  } catch {
    // Keep the HTTP status as the primary diagnostic when the body is not JSON.
  }
  if (response.status === 503 && body?.error?.code === 'feature_disabled') {
    if (checkOnly) {
      caseStoreHidden = true
    } else {
      fail('case store is hidden; refusing to overwrite the public-case snapshot')
    }
  } else {
    fail(`operations catalog returned HTTP ${response.status}`)
  }
}
const payload = caseStoreHidden ? { items: [] } : await response.json()
if (!caseStoreHidden && (!payload || !Array.isArray(payload.items))) {
  fail('operations catalog has no items array')
}

const items = payload.items.map(normalizeItem).sort((left, right) => {
  return (
    left.sortOrder - right.sortOrder ||
    left.title.localeCompare(right.title, 'zh-CN') ||
    left.caseId.localeCompare(right.caseId)
  )
})
if (new Set(items.map((item) => item.caseId)).size !== items.length) {
  fail('operations catalog contains duplicate caseId values')
}

const snapshot = {
  schema: 'soma-ops-public-cases/v1',
  operationsBase,
  fetchedAt: new Date().toISOString(),
  items
}

if (caseStoreHidden) {
  console.log('[ops-public-cases] case store is hidden; catalog comparison skipped')
} else if (checkOnly) {
  let existing
  try {
    existing = JSON.parse(await readFile(OUTPUT, 'utf8'))
  } catch (error) {
    fail(`cannot read ${OUTPUT}: ${error instanceof Error ? error.message : String(error)}`)
  }
  const comparable = (value) => JSON.stringify({ ...value, fetchedAt: null })
  if (comparable(existing) !== comparable(snapshot)) {
    fail('website public-case snapshot is stale; run npm run website:sync-cases')
  }
  console.log(`[ops-public-cases] current: ${items.length} published cases`)
} else {
  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  console.log(`[ops-public-cases] wrote ${items.length} published cases to ${OUTPUT}`)
}

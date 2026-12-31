import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseSystemSettingValue } from '../src/db/settings.js'

const SETTING_KEYS = ['site', 'support', 'customer_service', 'paid_sales', 'feature_flags'] as const
const DEFAULT_BASE_URL = 'https://soma.restin.top'
const DEFAULT_PAYLOAD_PATH = fileURLToPath(
  new URL('../config/site-settings.production.json', import.meta.url)
)

type SettingKey = (typeof SETTING_KEYS)[number]
type SettingsPayload = Record<SettingKey, unknown>

interface SettingRow {
  key: string
  value: unknown
}

export interface SettingApplyResult {
  key: SettingKey
  status: 'unchanged' | 'would-update' | 'updated'
  previousValue?: unknown
  nextValue: unknown
}

export interface SiteSettingsRunResult {
  ok: boolean
  mode: 'dry-run' | 'apply'
  baseUrl: string
  items: SettingApplyResult[]
}

interface RunOptions {
  baseUrl: string
  token: string
  payload: SettingsPayload
  apply: boolean
  fetchImpl?: typeof fetch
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

function equalsJson(left: unknown, right: unknown): boolean {
  return stableJson(left) === stableJson(right)
}

// The tracked JSON is the source of truth for launch settings, but the WeChat group block is
// operator-owned: the group QR code expires weekly and the name/note are edited from the admin
// console. A deploy must not silently revert those edits, so a non-empty stored value always wins.
// JSON values seed these fields only on the first write, when the stored value is still empty.
const OPERATOR_OWNED_FIELDS: Partial<Record<SettingKey, readonly string[]>> = {
  customer_service: ['wechatGroupQrUrl', 'wechatGroupName', 'wechatGroupNote']
}

function preserveOperatorOwnedFields(
  key: SettingKey,
  nextValue: unknown,
  previousValue: unknown
): unknown {
  const fields = OPERATOR_OWNED_FIELDS[key]
  if (!fields || !isRecord(nextValue) || !isRecord(previousValue)) return nextValue
  const merged: Record<string, unknown> = { ...nextValue }
  for (const field of fields) {
    const previous = previousValue[field]
    if (typeof previous === 'string' && previous.trim()) {
      merged[field] = previous
    }
  }
  return merged
}

export async function loadSiteSettingsPayload(
  path: string,
  options: { allowPaidSales?: boolean } = {}
): Promise<SettingsPayload> {
  const source = await readFile(path, 'utf8')
  let parsed: unknown
  try {
    parsed = JSON.parse(source)
  } catch (error) {
    throw new Error('Settings payload is not valid JSON: ' + path, { cause: error })
  }
  if (!isRecord(parsed)) throw new Error('Settings payload must be a JSON object.')

  const unknownKeys = Object.keys(parsed).filter(
    (key) =>
      !SETTING_KEYS.includes(key as SettingKey) &&
      !key.startsWith('_') &&
      key !== 'remaining_manual_fields'
  )
  if (unknownKeys.length > 0) {
    throw new Error(
      'Settings payload contains unsupported top-level keys: ' + unknownKeys.join(', ')
    )
  }

  const payload = {} as SettingsPayload
  for (const key of SETTING_KEYS) {
    if (!(key in parsed)) throw new Error('Settings payload is missing required key: ' + key)
    payload[key] = parseSystemSettingValue(key, parsed[key])
  }

  const paidSales = payload.paid_sales as Record<string, unknown>
  if (paidSales.enabled !== false && options.allowPaidSales !== true) {
    throw new Error('paid_sales.enabled must remain false in the GA settings payload.')
  }
  if (paidSales.enabled === true) {
    const reviewedAt = paidSales.disclosureReviewedAt
    const reviewedBy = paidSales.disclosureReviewedBy
    if (typeof reviewedAt !== 'string' || reviewedAt.trim().length === 0) {
      throw new Error('paid_sales.disclosureReviewedAt is required when paid sales are enabled.')
    }
    if (typeof reviewedBy !== 'string' || reviewedBy.trim().length === 0) {
      throw new Error('paid_sales.disclosureReviewedBy is required when paid sales are enabled.')
    }
  }
  return payload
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
    const detail = typeof body === 'string' ? body : JSON.stringify(body)
    throw new Error('HTTP ' + response.status + ' for ' + url + ': ' + detail)
  }
  return { status: response.status, body }
}

export async function runSiteSettings(options: RunOptions): Promise<SiteSettingsRunResult> {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = options.baseUrl.replace(/\/+$/u, '')
  const authorization = 'Bearer ' + options.token

  const listing = await requestJson(fetchImpl, baseUrl + '/v1/admin/settings', {
    headers: { authorization }
  })
  if (!isRecord(listing.body) || !Array.isArray(listing.body.items)) {
    throw new Error('Admin settings response does not contain an items array.')
  }
  const current = new Map<string, SettingRow>()
  for (const item of listing.body.items) {
    if (isRecord(item) && typeof item.key === 'string')
      current.set(item.key, item as unknown as SettingRow)
  }

  const items: SettingApplyResult[] = []
  for (const key of SETTING_KEYS) {
    const previousValue = current.get(key)?.value
    const nextValue = preserveOperatorOwnedFields(key, options.payload[key], previousValue)
    if (equalsJson(previousValue, nextValue)) {
      items.push({ key, status: 'unchanged', previousValue, nextValue })
      continue
    }
    if (!options.apply) {
      items.push({ key, status: 'would-update', previousValue, nextValue })
      continue
    }

    const response = await requestJson(
      fetchImpl,
      baseUrl + '/v1/admin/settings/' + encodeURIComponent(key),
      {
        method: 'PUT',
        headers: {
          authorization,
          'content-type': 'application/json',
          'idempotency-key': 'ga-settings-' + key + '-' + randomUUID()
        },
        body: JSON.stringify({
          value: nextValue,
          description: 'Soma GA launch settings (' + new Date().toISOString() + ')'
        })
      }
    )
    if (!isRecord(response.body) || !isRecord(response.body.setting)) {
      throw new Error('Setting ' + key + ' update did not return a setting object.')
    }
    if (!equalsJson(response.body.setting.value, nextValue)) {
      throw new Error(
        'Setting ' + key + ' update verification failed: server value differs from payload.'
      )
    }
    items.push({ key, status: 'updated', previousValue, nextValue })
  }

  return { ok: true, mode: options.apply ? 'apply' : 'dry-run', baseUrl, items }
}

function argumentValue(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  if (index >= 0) return argv[index + 1]
  const prefix = name + '='
  return argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length)
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(
      'Usage: npm run settings:apply -- [--dry-run|--apply] [--allow-paid-sales] [--base-url URL] [--payload PATH]\n' +
        'Authentication: set SOMA_ADMIN_TOKEN to an active super-admin bearer token.\n'
    )
    return
  }

  const apply = argv.includes('--apply')
  if (apply && argv.includes('--dry-run')) {
    throw new Error('Choose either --dry-run or --apply, not both.')
  }
  const token = process.env.SOMA_ADMIN_TOKEN?.trim()
  if (!token) throw new Error('SOMA_ADMIN_TOKEN is required.')

  const payloadPath = argumentValue(argv, '--payload') ?? DEFAULT_PAYLOAD_PATH
  const baseUrl = argumentValue(argv, '--base-url') ?? DEFAULT_BASE_URL
  const allowPaidSales = argv.includes('--allow-paid-sales') || !apply
  const payload = await loadSiteSettingsPayload(payloadPath, {
    allowPaidSales
  })
  if ((payload.paid_sales as Record<string, unknown>).enabled === true) {
    process.stderr.write(
      apply
        ? 'WARNING: paid sales will be enabled. Confirm the merchant subject and a real payment/refund drill first.\n'
        : 'READ-ONLY: the payload enables paid sales; applying it requires --allow-paid-sales.\n'
    )
  }
  const result = await runSiteSettings({ baseUrl, token, payload, apply })
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
}

const invokedPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : null
if (invokedPath === import.meta.url) {
  try {
    await main()
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n')
    process.exitCode = 1
  }
}

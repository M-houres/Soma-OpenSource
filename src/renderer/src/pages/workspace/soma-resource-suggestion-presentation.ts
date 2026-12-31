import type { DatabaseAccessPath } from '../../../../shared/soma-database-access'

export const SOMA_SUGGESTION_TYPES = ['skill', 'connector', 'database', 'expert'] as const
export type SomaSuggestionType = (typeof SOMA_SUGGESTION_TYPES)[number]

export const SOMA_SUGGESTION_STATUSES = [
  'installed',
  'not_installed',
  'connected',
  'not_connected',
  'needs_application',
  'paid',
  'directory_only'
] as const
export type SomaSuggestionStatus = (typeof SOMA_SUGGESTION_STATUSES)[number]

const ACCESS_PATHS: readonly DatabaseAccessPath[] = [
  'connector',
  'browser',
  'application',
  'paid',
  'directory'
]

export type SomaSuggestedResource = {
  id: string
  type: SomaSuggestionType
  name: string
  description: string
  status: SomaSuggestionStatus
  accessPath?: DatabaseAccessPath
  contextLabel?: string
}

export type SomaResourceSuggestion = {
  contextLabel?: string
  items: SomaSuggestedResource[]
  batchKey: string
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const isType = (value: unknown): value is SomaSuggestionType =>
  SOMA_SUGGESTION_TYPES.includes(value as SomaSuggestionType)

const isStatus = (value: unknown): value is SomaSuggestionStatus =>
  SOMA_SUGGESTION_STATUSES.includes(value as SomaSuggestionStatus)

const isAccessPath = (value: unknown): value is DatabaseAccessPath =>
  ACCESS_PATHS.includes(value as DatabaseAccessPath)

// Providers wrap MCP results in JSON text, content blocks, or a bridge envelope. The suggestion
// payload is the only object that carries an explicit boolean `accepted` discriminator.
const unwrapSuggestionPayload = (
  value: unknown,
  depth = 0
): Record<string, unknown> | undefined => {
  if (depth > 5) return undefined
  if (typeof value === 'string') {
    try {
      return unwrapSuggestionPayload(JSON.parse(value), depth + 1)
    } catch {
      return undefined
    }
  }
  const item = record(value)
  if (!item) return undefined
  if (typeof item.accepted === 'boolean') return item
  for (const nested of [item.structuredContent, item.result]) {
    const found = unwrapSuggestionPayload(nested, depth + 1)
    if (found) return found
  }
  if (Array.isArray(item.content)) {
    for (const block of item.content) {
      const found = unwrapSuggestionPayload(record(block)?.text, depth + 1)
      if (found) return found
    }
  }
  return undefined
}

export const somaSuggestionBatchKey = (
  items: readonly Pick<SomaSuggestedResource, 'id' | 'type'>[]
): string =>
  items
    .map((item) => `${item.type}:${item.id}`)
    .sort()
    .join('|')

export const readSomaResourceSuggestionResult = (
  value: unknown
): SomaResourceSuggestion | undefined => {
  const payload = unwrapSuggestionPayload(value)
  if (!payload || payload.accepted !== true || !Array.isArray(payload.items)) return undefined

  const items: SomaSuggestedResource[] = []
  const seen = new Set<string>()
  for (const raw of payload.items) {
    const item = record(raw)
    if (!item) continue
    const id = text(item.id)
    const name = text(item.name)
    if (!id || !name || !isType(item.type) || !isStatus(item.status)) continue
    // The server already filters these; keep a UI-side guard for replayed or synthetic results.
    if (item.status === 'installed' || item.status === 'connected') continue
    const key = `${item.type}:${id}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push({
      id,
      type: item.type,
      name,
      description: text(item.description) ?? '',
      status: item.status,
      ...(isAccessPath(item.accessPath) ? { accessPath: item.accessPath } : {}),
      ...(text(item.contextLabel) ? { contextLabel: text(item.contextLabel) } : {})
    })
    if (items.length === 3) break
  }

  if (items.length === 0) return undefined
  return {
    ...(items.find((item) => item.contextLabel)?.contextLabel
      ? { contextLabel: items.find((item) => item.contextLabel)!.contextLabel }
      : {}),
    items,
    batchKey: somaSuggestionBatchKey(items)
  }
}

export const isSomaSuggestResourceActivity = (identity: string | undefined): boolean => {
  const normalized = identity?.trim().toLowerCase()
  if (!normalized) return false
  return (
    normalized === 'suggest_resource' ||
    normalized === 'suggest resource' ||
    normalized.endsWith('__suggest_resource') ||
    normalized.endsWith('/suggest_resource') ||
    normalized.endsWith(':suggest_resource')
  )
}

export type SomaSuggestionAction = 'install' | 'connect' | 'open' | 'details' | 'specialist'

export const somaSuggestionAction = (
  item: Pick<SomaSuggestedResource, 'type' | 'status' | 'accessPath'>
): SomaSuggestionAction | undefined => {
  if (item.type === 'skill') return item.status === 'not_installed' ? 'install' : undefined
  if (item.type === 'connector') return item.status === 'not_connected' ? 'connect' : undefined
  if (item.type === 'expert') return item.status === 'not_installed' ? 'specialist' : undefined
  if (item.accessPath === 'connector' || item.accessPath === 'browser') return 'open'
  if (
    item.accessPath === 'paid' ||
    item.accessPath === 'application' ||
    item.accessPath === 'directory'
  )
    return 'details'
  if (item.status === 'not_connected') return 'open'
  return 'details'
}

const dismissedBatches = new Set<string>()

export const isSomaSuggestionBatchDismissed = (batchKey: string): boolean =>
  dismissedBatches.has(batchKey)

export const dismissSomaSuggestionBatch = (batchKey: string): void => {
  dismissedBatches.add(batchKey)
}

export const resetSomaSuggestionDismissals = (): void => {
  dismissedBatches.clear()
}

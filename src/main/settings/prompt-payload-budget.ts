import { Buffer } from 'node:buffer'

// The Soma model gateway is bounded in bytes, not tokens: an nginx ingress and a Fastify body limit
// sit in front of the provider. A long notebook session can therefore cross the transport ceiling
// long before it crosses the model's context window. This module makes that byte budget explicit.
//
// Reduction is deterministic and ordered by how little the model loses: stale tool output goes first
// (the Agent can re-run a cell to recover it), then very old prose, then oversized images. Recent
// turns and the system prompt are never dropped. If the payload still does not fit, the caller must
// fail with an actionable error instead of sending a request the ingress will reject opaquely.

const KIB = 1024
const MIB = 1024 * KIB

export const PROMPT_PAYLOAD_LIMIT_ENV = 'OPEN_SCIENCE_PROMPT_PAYLOAD_LIMIT_BYTES'
// Measured 2026-11-27 against https://soma.restin.top: the 2 MiB HTML 413 came from the origin
// nginx, not the CDN. The Aliyun ESA edge passed 20 MiB POST bodies, and after raising nginx to
// 24 MiB the only remaining ceiling is the gateway's own 16 MiB Fastify limit, which answers with
// structured JSON. The client budget stays below that app limit so a request is trimmed locally
// instead of being rejected after a multi-megabyte upload. Deployments with a stricter ingress set
// OPEN_SCIENCE_PROMPT_PAYLOAD_LIMIT_BYTES without shipping a new build.
export const MANAGED_GATEWAY_BODY_LIMIT_BYTES = 16 * MIB
export const DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES = 8 * MIB
export const MIN_PROMPT_PAYLOAD_LIMIT_BYTES = 256 * KIB
export const MAX_PROMPT_PAYLOAD_LIMIT_BYTES = 12 * MIB
export const SOMA_OPS_URL_ENV = 'SOMA_OPS_URL'
const DEFAULT_SOMA_OPS_URL = 'https://soma.restin.top'

export const somaManagedGatewayBaseUrl = (
  env: Readonly<Record<string, string | undefined>> = process.env
): string =>
  `${(env[SOMA_OPS_URL_ENV]?.trim() || DEFAULT_SOMA_OPS_URL).replace(/\/+$/u, '')}/v1/model-gateway`

// Only the managed gateway sits behind Soma's nginx body limit. Direct or self-hosted providers keep
// their own transport rules, so the budget must never silently truncate their requests.
export const isSomaManagedGatewayUrl = (
  url: string,
  env: Readonly<Record<string, string | undefined>> = process.env
): boolean => {
  try {
    return new URL(url).origin === new URL(somaManagedGatewayBaseUrl(env)).origin
  } catch {
    return false
  }
}

// Stable, machine-matchable copy. The renderer maps this prefix onto an actionable recovery hint
// instead of showing a raw gateway status.
export const PROMPT_TOO_LARGE_MESSAGE_PREFIX = 'This request is too large for the model gateway'

export const promptTooLargeMessage = (bytes: number, limitBytes: number): string =>
  `${PROMPT_TOO_LARGE_MESSAGE_PREFIX} (${Math.ceil(bytes / MIB)} MB of ` +
  `${Math.ceil(limitBytes / MIB)} MB). Start a new Session, or compact this one, then retry.`

// Used when the ingress itself answered 413 (nginx, ESA, or the gateway) before the client could
// measure anything. The numbers are unknown here, but the recovery path is the same.
export const payloadTooLargeStatusMessage = (): string =>
  `${PROMPT_TOO_LARGE_MESSAGE_PREFIX}. Start a new Session, or compact this one, then retry.`

// Tool results dominate growth in science sessions. Keep enough recent ones for the Agent to reason
// about its last steps; stub the rest.
const RECENT_TOOL_RESULTS_KEPT = 4
const RECENT_TURNS_KEPT = 2
// A single text block above this size is almost always a dump (coordinates, a file, a table).
const TEXT_BLOCK_CLAMP_CHARS = 32_000
const OLD_TURN_CLAMP_CHARS = 4_000
// Base64 grows by 4/3, so a 1.5 MB image already occupies 2 MB of the request.
const IMAGE_CLAMP_CHARS = 1_500_000
// Inline images share the transport budget with messages and tools. Keeping every image a long
// Session ever produced is what pushed real Sessions past the ingress ceiling, so cap the total and
// drop the oldest images first while preserving the newest visual context.
const IMAGE_TOTAL_BUDGET_CHARS_CAP = 9_000_000
const IMAGE_BUDGET_SHARE_OF_LIMIT = 0.6
const STUB_MIN_CHARS = 200

export const TOOL_RESULT_STUB =
  '[tool output omitted to fit the model gateway request limit; re-run the step if the detail is needed again]'
export const IMAGE_STUB = '[image omitted to fit the model gateway request limit]'
const TEXT_CLAMP_SUFFIX = '\n…[truncated to fit the model gateway request limit]'

export type PromptPayloadReduction = Readonly<{
  toolResultsStubbed: number
  textBlocksClamped: number
  imagesDropped: number
}>

export type PromptPayloadBudgetResult =
  | Readonly<{
      ok: true
      body: unknown
      // The exact JSON that will go on the wire. Callers must send this instead of re-serializing
      // the body, so a multi-megabyte request is converted to text exactly once.
      serialized: string
      bytes: number
      reduced: boolean
      reduction: PromptPayloadReduction
    }>
  | Readonly<{ ok: false; bytes: number; limitBytes: number }>

type BudgetState = { bytes: number }

type MutableReduction = {
  toolResultsStubbed: number
  textBlocksClamped: number
  imagesDropped: number
}
type JsonRecord = Record<string, unknown>

const emptyReduction = (): MutableReduction => ({
  toolResultsStubbed: 0,
  textBlocksClamped: 0,
  imagesDropped: 0
})

export const serializePromptPayload = (
  value: unknown
): Readonly<{ serialized: string; bytes: number }> => {
  const serialized = JSON.stringify(value)
  if (serialized === undefined) return { serialized: '', bytes: 0 }
  return { serialized, bytes: Buffer.byteLength(serialized, 'utf8') }
}

export const jsonByteLength = (value: unknown): number => serializePromptPayload(value).bytes

export const resolvePromptPayloadLimit = (
  env: Readonly<Record<string, string | undefined>> = process.env
): number => {
  const raw = env[PROMPT_PAYLOAD_LIMIT_ENV]?.trim()
  if (!raw || !/^\d{4,10}$/u.test(raw)) return DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed)) return DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES
  return Math.min(MAX_PROMPT_PAYLOAD_LIMIT_BYTES, Math.max(MIN_PROMPT_PAYLOAD_LIMIT_BYTES, parsed))
}

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isDataUrl = (value: string): boolean =>
  value.startsWith('data:') && value.includes(';base64,')

// Anthropic tool_result blocks, OpenAI tool messages, and Responses function_call_output items all
// carry a payload the Agent can reproduce by re-running the step.
const TOOL_RESULT_TYPES = new Set(['tool_result', 'function_call_output', 'computer_call_output'])
const TOOL_ROLES = new Set(['tool', 'function'])
const TEXT_PART_TYPES = new Set(['text', 'input_text', 'output_text'])

type ToolResultLocation = Readonly<{ path: readonly (string | number)[]; chars: number }>

const contentChars = (value: JsonRecord): number => {
  const content = value.content ?? value.output
  if (typeof content === 'string') return content.length
  if (!Array.isArray(content)) return 0
  return content.reduce<number>((total, part) => {
    if (typeof part === 'string') return total + part.length
    if (!isRecord(part)) return total
    return total + (typeof part.text === 'string' ? part.text.length : 0)
  }, 0)
}

const toolResultLocations = (root: unknown): ToolResultLocation[] => {
  const found: ToolResultLocation[] = []
  const visit = (value: unknown, path: (string | number)[]): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, [...path, index]))
      return
    }
    if (!isRecord(value)) return
    const type = typeof value.type === 'string' ? value.type : undefined
    const role = typeof value.role === 'string' ? value.role : undefined
    if (
      (type !== undefined && TOOL_RESULT_TYPES.has(type)) ||
      (role !== undefined && TOOL_ROLES.has(role))
    ) {
      found.push({ path, chars: contentChars(value) })
      return
    }
    for (const [key, child] of Object.entries(value)) visit(child, [...path, key])
  }
  visit(root, [])
  return found
}

const getAtPath = (root: unknown, path: readonly (string | number)[]): unknown => {
  let current: unknown = root
  for (const segment of path) {
    if (typeof segment === 'number') {
      if (!Array.isArray(current)) return undefined
      current = current[segment]
      continue
    }
    if (!isRecord(current)) return undefined
    current = current[segment]
  }
  return current
}

// JSON-encoded string content length, minus the two surrounding quotes. Accounting edits this way
// keeps the running total exact without re-serializing the whole request after every change.
const jsonStringBytes = (value: string): number => {
  const encoded = JSON.stringify(value)
  return encoded === undefined ? 0 : Buffer.byteLength(encoded, 'utf8') - 2
}

const replaceString = (
  holder: JsonRecord,
  key: string,
  next: string,
  state: BudgetState
): boolean => {
  const previous = holder[key]
  if (typeof previous !== 'string' || previous === next) return false
  holder[key] = next
  state.bytes += jsonStringBytes(next) - jsonStringBytes(previous)
  return true
}

// Rewrites one tool result in place. Arrays keep their block structure so provider schemas stay
// valid; only the text payload is replaced.
const stubToolResult = (value: unknown, state: BudgetState): boolean => {
  if (!isRecord(value)) return false
  let changed = false
  for (const key of ['content', 'output'] as const) {
    const payload = value[key]
    if (typeof payload === 'string') {
      if (payload.length <= STUB_MIN_CHARS) continue
      changed = replaceString(value, key, TOOL_RESULT_STUB, state) || changed
      continue
    }
    if (!Array.isArray(payload)) continue
    for (const part of payload) {
      if (typeof part !== 'object' || part === null || !isRecord(part)) continue
      if (typeof part.text !== 'string' || part.text.length <= STUB_MIN_CHARS) continue
      changed = replaceString(part, 'text', TOOL_RESULT_STUB, state) || changed
    }
  }
  return changed
}

const clampTextBlock = (
  value: JsonRecord,
  limit: number,
  reduction: MutableReduction,
  state: BudgetState
): void => {
  const content = value.content
  if (typeof content === 'string' && !isDataUrl(content) && content.length > limit) {
    if (replaceString(value, 'content', `${content.slice(0, limit)}${TEXT_CLAMP_SUFFIX}`, state)) {
      reduction.textBlocksClamped += 1
    }
    return
  }
  if (!Array.isArray(content)) return
  for (const part of content) {
    if (typeof part !== 'object' || part === null || !isRecord(part)) continue
    const type = typeof part.type === 'string' ? part.type : 'text'
    if (!TEXT_PART_TYPES.has(type)) continue
    if (typeof part.text !== 'string' || part.text.length <= limit) continue
    if (replaceString(part, 'text', `${part.text.slice(0, limit)}${TEXT_CLAMP_SUFFIX}`, state)) {
      reduction.textBlocksClamped += 1
    }
  }
}

type ImagePartLocation = Readonly<{ part: JsonRecord; chars: number }>

const imagePartUrl = (part: JsonRecord): string | undefined => {
  const type = typeof part.type === 'string' ? part.type : undefined
  if (type !== 'image_url' && type !== 'input_image' && type !== 'image') return undefined
  const imageUrl = part.image_url
  if (typeof imageUrl === 'string') return imageUrl
  if (isRecord(imageUrl) && typeof imageUrl.url === 'string') return imageUrl.url
  if (typeof part.data === 'string') return part.data
  if (isRecord(part.source) && typeof part.source.data === 'string') return part.source.data
  return undefined
}

const imagePartLocations = (root: unknown): ImagePartLocation[] => {
  const found: ImagePartLocation[] = []
  for (const array of turnArrays(root)) {
    for (const item of array) {
      if (!isRecord(item)) continue
      const content = item.content
      if (!Array.isArray(content)) continue
      for (const part of content) {
        if (!isRecord(part)) continue
        const url = imagePartUrl(part)
        if (url !== undefined) found.push({ part, chars: url.length })
      }
    }
  }
  return found
}

const dropImagePart = (
  { part }: ImagePartLocation,
  state: BudgetState,
  reduction: MutableReduction
): void => {
  const before = Buffer.byteLength(JSON.stringify(part), 'utf8')
  delete part.image_url
  delete part.source
  delete part.data
  delete part.file_id
  part.type = 'text'
  part.text = IMAGE_STUB
  state.bytes += Buffer.byteLength(JSON.stringify(part), 'utf8') - before
  reduction.imagesDropped += 1
}

// The message arrays whose recency decides what counts as "old".
const turnArrays = (root: unknown): unknown[][] => {
  if (!isRecord(root)) return []
  const arrays: unknown[][] = []
  for (const key of ['messages', 'input'] as const) {
    const candidate = root[key]
    if (Array.isArray(candidate) && candidate.length > 0) arrays.push(candidate)
  }
  return arrays
}

const isProtectedRole = (value: JsonRecord): boolean =>
  value.role === 'system' || value.role === 'developer'

const applyToolResultTier = (
  root: unknown,
  limitBytes: number,
  state: BudgetState,
  reduction: MutableReduction
): void => {
  // Oldest first, and stop as soon as the running total covers the overflow. Byte accounting is
  // exact per edit, so no tier has to re-serialize the whole payload to find out where it stands.
  const locations = toolResultLocations(root)
  const stubbable = locations.slice(0, Math.max(0, locations.length - RECENT_TOOL_RESULTS_KEPT))
  for (const location of stubbable) {
    if (state.bytes <= limitBytes) break
    if (stubToolResult(getAtPath(root, location.path), state)) reduction.toolResultsStubbed += 1
  }
}

const applyOldTurnTier = (
  root: unknown,
  limitBytes: number,
  state: BudgetState,
  reduction: MutableReduction
): void => {
  for (const array of turnArrays(root)) {
    const conversational = array
      .map((item, index) => ({ item, index }))
      .filter(
        (entry): entry is { item: JsonRecord; index: number } =>
          isRecord(entry.item) && !isProtectedRole(entry.item)
      )
    const recent = new Set(conversational.slice(-RECENT_TURNS_KEPT).map((entry) => entry.index))
    for (const entry of conversational) {
      if (state.bytes <= limitBytes) return
      if (recent.has(entry.index)) continue
      clampTextBlock(entry.item, OLD_TURN_CLAMP_CHARS, reduction, state)
    }
  }
}

const applyAllTextTier = (
  root: unknown,
  limitBytes: number,
  state: BudgetState,
  reduction: MutableReduction
): void => {
  for (const array of turnArrays(root)) {
    for (const item of array) {
      if (state.bytes <= limitBytes) return
      if (!isRecord(item) || isProtectedRole(item)) continue
      clampTextBlock(item, TEXT_BLOCK_CLAMP_CHARS, reduction, state)
    }
  }
}

const applyImageTier = (
  root: unknown,
  limitBytes: number,
  state: BudgetState,
  reduction: MutableReduction
): void => {
  const locations = imagePartLocations(root)
  if (locations.length === 0) return

  // A single image that alone dominates the request cannot be repaired by trimming text.
  const survivors: ImagePartLocation[] = []
  for (const location of locations) {
    if (location.chars > IMAGE_CLAMP_CHARS) dropImagePart(location, state, reduction)
    else survivors.push(location)
  }

  // Oldest first: the newest image is the visual context the Agent is most likely to still need.
  const totalBudget = Math.min(
    IMAGE_TOTAL_BUDGET_CHARS_CAP,
    Math.floor(limitBytes * IMAGE_BUDGET_SHARE_OF_LIMIT)
  )
  let totalChars = survivors.reduce((total, location) => total + location.chars, 0)
  for (const location of survivors) {
    if (state.bytes <= limitBytes && totalChars <= totalBudget) break
    dropImagePart(location, state, reduction)
    totalChars -= location.chars
  }
}

const reducePayload = (
  root: unknown,
  limitBytes: number,
  originalBytes: number,
  reduction: MutableReduction
): number => {
  const state: BudgetState = { bytes: originalBytes }
  applyToolResultTier(root, limitBytes, state, reduction)
  if (state.bytes > limitBytes) applyOldTurnTier(root, limitBytes, state, reduction)
  if (state.bytes > limitBytes) applyAllTextTier(root, limitBytes, state, reduction)
  if (state.bytes > limitBytes) applyImageTier(root, limitBytes, state, reduction)
  return state.bytes
}

/**
 * Fits a provider request under the model-gateway byte ceiling.
 *
 * Returns the original object untouched when it already fits. Otherwise returns a reduced copy plus
 * counters for logging. `ok: false` means the request cannot be made safely; the caller must surface
 * an actionable error rather than sending it to an ingress that will answer 413.
 */
export const budgetPromptPayload = (
  body: unknown,
  limitBytes: number = DEFAULT_PROMPT_PAYLOAD_LIMIT_BYTES
): PromptPayloadBudgetResult => {
  const { serialized, bytes: originalBytes } = serializePromptPayload(body)
  if (originalBytes <= limitBytes) {
    return {
      ok: true,
      body,
      serialized,
      bytes: originalBytes,
      reduced: false,
      reduction: emptyReduction()
    }
  }

  let working: unknown
  try {
    working = JSON.parse(serialized) as unknown
  } catch {
    return { ok: false, bytes: originalBytes, limitBytes }
  }
  const reduction = emptyReduction()
  const bytes = reducePayload(working, limitBytes, originalBytes, reduction)
  if (bytes > limitBytes) return { ok: false, bytes, limitBytes }
  const final = JSON.stringify(working) ?? ''
  const finalBytes = Buffer.byteLength(final, 'utf8')
  if (finalBytes > limitBytes) return { ok: false, bytes: finalBytes, limitBytes }
  return { ok: true, body: working, serialized: final, bytes: finalBytes, reduced: true, reduction }
}

import { Tiktoken } from 'js-tiktoken/lite'
import o200kBase from 'js-tiktoken/ranks/o200k_base'

const tokenizer = new Tiktoken(o200kBase)

// Chat templates, tool schemas, and provider-side message framing are not
// represented one-for-one in JSON. Reserve a fixed margin plus a 20% safety
// buffer so the preauthorization remains conservative without treating every
// UTF-8 byte as a token.
const FRAMING_TOKEN_MARGIN = 256
const SAFETY_NUMERATOR = 6n
const SAFETY_DENOMINATOR = 5n

// A remote or inline image is sent as a small URL in the JSON body but is
// billed as vision input. Budget for a high-detail image instead of counting
// its base64 payload as language tokens.
const IMAGE_TOKEN_BUDGET = 4_096
const IMAGE_PLACEHOLDER = '[image omitted from token estimate]'
const IMAGE_KEYS = new Set(['image_url', 'input_image'])
const NON_PROMPT_TOP_LEVEL_FIELDS = new Set([
  'stream',
  'stream_options',
  'max_tokens',
  'max_completion_tokens'
])

const DATA_IMAGE_PREFIX = /^data:image\/[a-z0-9.+-]+;base64,/iu

interface SanitizedValue {
  value: unknown
  images: number
}

function sanitizeValue(value: unknown, key?: string): SanitizedValue {
  if (typeof value === 'string') {
    if (
      DATA_IMAGE_PREFIX.test(value) ||
      (key !== undefined && IMAGE_KEYS.has(key) && value.length > 0)
    ) {
      return { value: IMAGE_PLACEHOLDER, images: 1 }
    }
    return { value, images: 0 }
  }

  if (Array.isArray(value)) {
    let images = 0
    const sanitized = value.map((entry) => {
      const result = sanitizeValue(entry)
      images += result.images
      return result.value
    })
    return { value: sanitized, images }
  }

  if (!value || typeof value !== 'object') {
    return { value, images: 0 }
  }

  const record = value as Record<string, unknown>
  if (
    record.type === 'base64' &&
    typeof record.data === 'string' &&
    typeof record.media_type === 'string'
  ) {
    return { value: IMAGE_PLACEHOLDER, images: 1 }
  }
  // OpenAI-compatible transports represent remote images as a URL nested under
  // image_url. Anthropic's native image blocks use a nested source object.
  // Count these as one bounded vision input instead of tokenizing the URL or
  // mistaking a remote image for no image at all.
  if (record.type === 'image_url' || record.type === 'input_image') {
    return { value: IMAGE_PLACEHOLDER, images: 1 }
  }
  if (record.type === 'image' && record.source && typeof record.source === 'object') {
    return { value: IMAGE_PLACEHOLDER, images: 1 }
  }

  let images = 0
  const sanitized: Record<string, unknown> = {}
  for (const [entryKey, entryValue] of Object.entries(record)) {
    const result = sanitizeValue(entryValue, entryKey)
    sanitized[entryKey] = result.value
    images += result.images
  }
  return { value: sanitized, images }
}

/**
 * Estimate the input-token budget that must be reserved before forwarding a
 * chat-completions request. The result covers message text, system prompts,
 * and tool schemas while keeping inline images at a bounded vision budget.
 */
export function estimateModelInputTokens(body: Record<string, unknown>): bigint {
  const promptBody: Record<string, unknown> = {}
  let images = 0
  for (const [key, value] of Object.entries(body)) {
    if (NON_PROMPT_TOP_LEVEL_FIELDS.has(key)) continue
    const result = sanitizeValue(value, key)
    promptBody[key] = result.value
    images += result.images
  }

  const serialized = JSON.stringify(promptBody)
  let encodedTokens: number
  try {
    encodedTokens = tokenizer.encode(serialized, 'all').length
  } catch {
    // Never under-reserve if the tokenizer encounters an unsupported input.
    // The old byte upper bound is intentionally retained only as a fail-safe.
    const bytes = Buffer.byteLength(serialized, 'utf8')
    encodedTokens = bytes + Math.max(256, Math.ceil(bytes / 10))
  }

  const estimated = BigInt(encodedTokens + images * IMAGE_TOKEN_BUDGET + FRAMING_TOKEN_MARGIN)
  return (estimated * SAFETY_NUMERATOR + SAFETY_DENOMINATOR - 1n) / SAFETY_DENOMINATOR
}

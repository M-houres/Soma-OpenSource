export type ResponseCacheOptions = {
  ttlMs: number
  maxEntries?: number
  maxBytes?: number
  maxEntryBytes?: number
  now?: () => number
}

type CacheEntry = {
  bodyText: string
  bytes: number
  expiresAt: number
}

const DEFAULT_MAX_ENTRIES = 64
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024
const DEFAULT_MAX_ENTRY_BYTES = 4 * 1024 * 1024
const encoder = new TextEncoder()
const positiveInt = (value: number | undefined, fallback: number): number => {
  const parsed = value != null && Number.isFinite(value) ? Math.trunc(value) : fallback
  return Math.max(1, parsed)
}

// Process-local, bounded LRU for successful public GET responses. Values are immutable strings so
// every caller still receives its own parsed object and cannot mutate another caller's result.
export class PublicResponseCache {
  private readonly entries = new Map<string, CacheEntry>()
  private readonly ttlMs: number
  private readonly maxEntries: number
  private readonly maxBytes: number
  private readonly maxEntryBytes: number
  private readonly now: () => number
  private totalBytes = 0

  constructor(options: ResponseCacheOptions) {
    this.ttlMs = Number.isFinite(options.ttlMs) ? Math.max(0, options.ttlMs) : 0
    this.maxEntries = positiveInt(options.maxEntries, DEFAULT_MAX_ENTRIES)
    this.maxBytes = positiveInt(options.maxBytes, DEFAULT_MAX_BYTES)
    this.maxEntryBytes = positiveInt(options.maxEntryBytes, DEFAULT_MAX_ENTRY_BYTES)
    this.now = options.now ?? (() => Date.now())
  }

  get(key: string): string | undefined {
    if (this.ttlMs <= 0) return undefined
    const entry = this.entries.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= this.now()) {
      this.delete(key)
      return undefined
    }
    // Refresh insertion order so the least recently used entry is evicted first.
    this.entries.delete(key)
    this.entries.set(key, entry)
    return entry.bodyText
  }

  set(key: string, bodyText: string): void {
    if (this.ttlMs <= 0) return
    const bytes = encoder.encode(bodyText).byteLength
    if (bytes > this.maxEntryBytes || bytes > this.maxBytes) return
    if (this.entries.has(key)) this.delete(key)
    while (this.entries.size >= this.maxEntries || this.totalBytes + bytes > this.maxBytes) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.delete(oldest)
    }
    this.entries.set(key, { bodyText, bytes, expiresAt: this.now() + this.ttlMs })
    this.totalBytes += bytes
  }

  clear(): void {
    this.entries.clear()
    this.totalBytes = 0
  }

  private delete(key: string): void {
    const entry = this.entries.get(key)
    if (!entry) return
    this.entries.delete(key)
    this.totalBytes -= entry.bytes
  }
}

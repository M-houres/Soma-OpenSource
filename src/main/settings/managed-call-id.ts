import { randomUUID } from 'node:crypto'

type HeaderValue = string | string[] | undefined

interface CallIdEntry {
  callId: string
  expiresAt: number
}

export function providerRetryCount(headers: Record<string, HeaderValue>): number {
  const raw = headers['x-stainless-retry-count']
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value || !/^\d+$/u.test(value)) return 0
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : 0
}

export class ManagedCallIdRegistry {
  private readonly entries = new Map<string, CallIdEntry>()
  private readonly ttlMs: number
  private readonly maxEntries: number

  constructor(options: { ttlMs?: number; maxEntries?: number } = {}) {
    this.ttlMs = options.ttlMs ?? 15 * 60_000
    this.maxEntries = options.maxEntries ?? 512
  }

  callIdFor(
    headers: Record<string, HeaderValue>,
    requestKey: string,
    options: { forceNew?: boolean } = {}
  ): string {
    const now = Date.now()
    this.prune(now)
    if (!options.forceNew && providerRetryCount(headers) > 0) {
      const existing = this.entries.get(requestKey)
      if (existing && existing.expiresAt > now) return existing.callId
    }

    const callId = randomUUID()
    this.entries.delete(requestKey)
    this.entries.set(requestKey, { callId, expiresAt: now + this.ttlMs })
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string | undefined
      if (!oldest) break
      this.entries.delete(oldest)
    }
    return callId
  }

  clear(): void {
    this.entries.clear()
  }

  private prune(now: number): void {
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key)
    }
  }
}

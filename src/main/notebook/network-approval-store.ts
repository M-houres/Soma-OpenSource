import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'

import type { NotebookPendingNetworkApproval } from '../../shared/notebook-network-settings'
import { normalizePendingNetworkApprovals } from '../../shared/notebook-network'

const DEFAULT_TTL_MS = 60 * 60 * 1000
const DEFAULT_MAX_ENTRIES = 64

type NotebookNetworkApprovalStoreOptions = Readonly<{
  path?: string
  now?: () => number
  ttlMs?: number
  maxEntries?: number
}>

// A small, atomically replaced host-owned file keeps pending approvals across process loss without
// writing them into Session transcripts or renderer state. One-time consumption writes the removal
// before returning authority so a crash cannot resurrect an already-consumed grant.
class NotebookNetworkApprovalStore {
  private readonly now: () => number
  private readonly ttlMs: number
  private readonly maxEntries: number
  private approvals: NotebookPendingNetworkApproval[] = []
  private loaded = false

  constructor(private readonly options: NotebookNetworkApprovalStoreOptions = {}) {
    this.now = options.now ?? Date.now
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES
  }

  load(): void {
    if (this.loaded) return
    const path = this.options.path
    if (!path || !existsSync(path)) {
      this.loaded = true
      return
    }
    let raw: string
    try {
      raw = readFileSync(path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.loaded = true
        return
      }
      throw error
    }
    this.loaded = true
    try {
      const input = JSON.parse(raw) as unknown
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        (input as { version?: unknown }).version !== 1
      ) {
        this.approvals = []
        return
      }
      this.approvals = normalizePendingNetworkApprovals(
        (input as { approvals?: unknown }).approvals
      )
      this.pruneExpired()
    } catch {
      // Corrupt operational approval state fails closed. The next explicit approval replaces it.
      this.approvals = []
    }
  }

  list(): readonly NotebookPendingNetworkApproval[] {
    this.load()
    this.pruneExpired()
    return this.approvals.map((approval) => structuredClone(approval))
  }

  find(
    predicate: (approval: NotebookPendingNetworkApproval) => boolean
  ): NotebookPendingNetworkApproval | undefined {
    this.load()
    this.pruneExpired()
    const match = this.approvals.find(predicate)
    return match ? structuredClone(match) : undefined
  }

  upsert(approval: NotebookPendingNetworkApproval): void {
    this.load()
    this.pruneExpired()
    const now = this.now()
    const bounded = {
      ...approval,
      expiresAt: Math.min(approval.expiresAt, now + this.ttlMs)
    }
    if (bounded.expiresAt <= now) throw new Error('Notebook network approval is already expired.')
    const remaining = this.approvals.filter((entry) => entry.requestId !== approval.requestId)
    const normalized = normalizePendingNetworkApprovals([...remaining, bounded])
    if (normalized.length !== remaining.length + 1) {
      throw new Error('Invalid Notebook network approval record.')
    }
    this.commit(normalized.slice(-this.maxEntries))
  }

  remove(requestId: string): boolean {
    this.load()
    this.pruneExpired()
    const next = this.approvals.filter((entry) => entry.requestId !== requestId)
    if (next.length === this.approvals.length) return false
    this.commit(next)
    return true
  }

  consumeMany(
    predicate: (approval: NotebookPendingNetworkApproval) => boolean
  ): NotebookPendingNetworkApproval[] {
    this.load()
    this.pruneExpired()
    const matches = this.approvals.filter(
      (entry) => entry.state === 'continuing' && predicate(entry)
    )
    if (matches.length === 0) return []
    const consumed = new Set(matches.map((entry) => entry.requestId))
    const next = this.approvals.filter((entry) => !consumed.has(entry.requestId))
    // Persist the removal before returning any one-time authority.
    this.commit(next)
    return matches.map((entry) => structuredClone(entry))
  }

  private pruneExpired(): void {
    const now = this.now()
    this.approvals = this.approvals.filter((approval) => approval.expiresAt > now)
  }

  private commit(next: NotebookPendingNetworkApproval[]): void {
    const normalized = normalizePendingNetworkApprovals(next)
    const path = this.options.path
    if (path) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      const temporary = `${path}.${randomUUID()}.tmp`
      try {
        writeFileSync(
          temporary,
          `${JSON.stringify({ version: 1, approvals: normalized }, null, 2)}\n`,
          { encoding: 'utf8', mode: 0o600 }
        )
        renameSync(temporary, path)
      } catch (error) {
        rmSync(temporary, { force: true })
        throw error
      }
    }
    this.approvals = normalized
  }
}

export { DEFAULT_MAX_ENTRIES, DEFAULT_TTL_MS, NotebookNetworkApprovalStore }
export type { NotebookNetworkApprovalStoreOptions }

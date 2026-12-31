import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { isIP } from 'node:net'

import type { NotebookNetworkDestinationDecision } from '@aipoch/notebook-network-sandbox'

import { normalizeNetworkHostname } from '../../shared/notebook-network'

const DEFAULT_DNS_EVIDENCE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const DEFAULT_DNS_EVIDENCE_MAX_ENTRIES = 256
const DEFAULT_DNS_EVIDENCE_MAX_HISTORY = 16
const DEFAULT_DNS_EVIDENCE_REFRESH_MS = 60 * 60 * 1000
const MAX_DNS_ADDRESSES = 32
const MAX_REASON_LENGTH = 160

type DnsProtocol = 'http' | 'https'
type DnsLookupOutcome = 'resolved' | 'failed' | 'skipped-literal' | 'not-requested'
type PolicyDecision = 'allow' | 'ask' | 'deny'
type FinalOutcome = 'allow' | 'deny'
type DecisionSource = 'policy' | 'approval' | 'policy-unavailable' | 'execution-expired'
type DecisionReasonSource =
  'shared-http' | 'private-service' | 'allowed-domain' | 'explicit' | 'unknown' | 'denied'

export type NotebookNetworkDnsEvidenceHistoryEntry = Readonly<{
  observedAt: number
  addresses: readonly string[]
  previousAddresses: readonly string[]
  changed: boolean
  policyDecision: PolicyDecision
  outcome: FinalOutcome
  decisionSource: DecisionSource
  source?: DecisionReasonSource
  reason?: string
}>

export type NotebookNetworkDnsEvidenceRecord = Readonly<{
  hostname: string
  port: number
  protocol: DnsProtocol
  addresses: readonly string[]
  previousAddresses: readonly string[]
  changed: boolean
  dns: DnsLookupOutcome
  policyDecision: PolicyDecision
  outcome: FinalOutcome
  decisionSource: DecisionSource
  source?: DecisionReasonSource
  reason?: string
  firstObservedAt: number
  lastObservedAt: number
  expiresAt: number
  changeCount: number
  history: readonly NotebookNetworkDnsEvidenceHistoryEntry[]
}>

type NotebookNetworkDnsEvidenceStoreOptions = Readonly<{
  path?: string
  now?: () => number
  ttlMs?: number
  maxEntries?: number
  maxHistory?: number
  refreshMs?: number
}>

const PROTOCOLS = new Set<DnsProtocol>(['http', 'https'])
const DNS_OUTCOMES = new Set<DnsLookupOutcome>([
  'resolved',
  'failed',
  'skipped-literal',
  'not-requested'
])
const POLICY_DECISIONS = new Set<PolicyDecision>(['allow', 'ask', 'deny'])
const FINAL_OUTCOMES = new Set<FinalOutcome>(['allow', 'deny'])
const DECISION_SOURCES = new Set<DecisionSource>([
  'policy',
  'approval',
  'policy-unavailable',
  'execution-expired'
])
const DECISION_REASON_SOURCES = new Set<DecisionReasonSource>([
  'shared-http',
  'private-service',
  'allowed-domain',
  'explicit',
  'unknown',
  'denied'
])

const nonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const canonicalAddress = (value: string): string | undefined => {
  const unscoped = value.split('%', 1)[0] ?? ''
  const family = isIP(unscoped)
  if (family === 0) return undefined
  if (family === 6) {
    try {
      return new URL(`http://[${unscoped}]/`).hostname.slice(1, -1).toLowerCase()
    } catch {
      return undefined
    }
  }
  return unscoped
}

const normalizeAddresses = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value) || value.length > MAX_DNS_ADDRESSES) return undefined
  const addresses: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string') return undefined
    const address = canonicalAddress(entry)
    if (!address) return undefined
    addresses.push(address)
  }
  return [...new Set(addresses)].sort()
}

const normalizeReason = (value: unknown): string | undefined => {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > MAX_REASON_LENGTH || /[\r\n\0]/u.test(value)) {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

const normalizeSource = (value: unknown): DecisionReasonSource | undefined =>
  typeof value === 'string' && DECISION_REASON_SOURCES.has(value as DecisionReasonSource)
    ? (value as DecisionReasonSource)
    : undefined

const sameAddresses = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((address, index) => address === right[index])

const normalizeHistory = (
  value: unknown,
  maxHistory: number
): NotebookNetworkDnsEvidenceHistoryEntry[] | undefined => {
  if (!Array.isArray(value) || value.length > maxHistory) return undefined
  const history: NotebookNetworkDnsEvidenceHistoryEntry[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return undefined
    const record = entry as Record<string, unknown>
    const addresses = normalizeAddresses(record.addresses)
    const previousAddresses = normalizeAddresses(record.previousAddresses)
    if (
      !nonNegativeInteger(record.observedAt) ||
      !addresses ||
      !previousAddresses ||
      typeof record.changed !== 'boolean' ||
      !POLICY_DECISIONS.has(record.policyDecision as PolicyDecision) ||
      !FINAL_OUTCOMES.has(record.outcome as FinalOutcome) ||
      !DECISION_SOURCES.has(record.decisionSource as DecisionSource)
    ) {
      return undefined
    }
    const source = normalizeSource(record.source)
    if (record.source !== undefined && !source) return undefined
    const reason = normalizeReason(record.reason)
    if (record.reason !== undefined && !reason) return undefined
    history.push({
      observedAt: Number(record.observedAt),
      addresses,
      previousAddresses,
      changed: record.changed,
      policyDecision: record.policyDecision as PolicyDecision,
      outcome: record.outcome as FinalOutcome,
      decisionSource: record.decisionSource as DecisionSource,
      ...(source ? { source } : {}),
      ...(reason ? { reason } : {})
    })
  }
  return history
}

export const normalizeNotebookNetworkDnsEvidenceRecords = (
  value: unknown,
  maxHistory = DEFAULT_DNS_EVIDENCE_MAX_HISTORY
): NotebookNetworkDnsEvidenceRecord[] => {
  if (!Array.isArray(value)) return []
  const records: NotebookNetworkDnsEvidenceRecord[] = []
  const keys = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return []
    const record = entry as Record<string, unknown>
    const hostname =
      typeof record.hostname === 'string' ? normalizeNetworkHostname(record.hostname) : undefined
    const addresses = normalizeAddresses(record.addresses)
    const previousAddresses = normalizeAddresses(record.previousAddresses)
    const protocol =
      typeof record.protocol === 'string' && PROTOCOLS.has(record.protocol as DnsProtocol)
        ? (record.protocol as DnsProtocol)
        : undefined
    const source = normalizeSource(record.source)
    const reason = normalizeReason(record.reason)
    const history = normalizeHistory(record.history, maxHistory)
    if (
      !hostname ||
      !protocol ||
      !Number.isInteger(record.port) ||
      Number(record.port) < 1 ||
      Number(record.port) > 65_535 ||
      !addresses ||
      !previousAddresses ||
      typeof record.changed !== 'boolean' ||
      !DNS_OUTCOMES.has(record.dns as DnsLookupOutcome) ||
      !POLICY_DECISIONS.has(record.policyDecision as PolicyDecision) ||
      !FINAL_OUTCOMES.has(record.outcome as FinalOutcome) ||
      !DECISION_SOURCES.has(record.decisionSource as DecisionSource) ||
      (record.source !== undefined && !source) ||
      (record.reason !== undefined && !reason) ||
      !nonNegativeInteger(record.firstObservedAt) ||
      !nonNegativeInteger(record.lastObservedAt) ||
      !nonNegativeInteger(record.expiresAt) ||
      Number(record.lastObservedAt) < Number(record.firstObservedAt) ||
      Number(record.expiresAt) < Number(record.lastObservedAt) ||
      !nonNegativeInteger(record.changeCount) ||
      !history
    ) {
      return []
    }
    const key = `${protocol}://${hostname}:${Number(record.port)}`
    if (keys.has(key)) return []
    keys.add(key)
    records.push({
      hostname,
      port: Number(record.port),
      protocol,
      addresses,
      previousAddresses,
      changed: record.changed,
      dns: record.dns as DnsLookupOutcome,
      policyDecision: record.policyDecision as PolicyDecision,
      outcome: record.outcome as FinalOutcome,
      decisionSource: record.decisionSource as DecisionSource,
      ...(source ? { source } : {}),
      ...(reason ? { reason } : {}),
      firstObservedAt: Number(record.firstObservedAt),
      lastObservedAt: Number(record.lastObservedAt),
      expiresAt: Number(record.expiresAt),
      changeCount: Number(record.changeCount),
      history
    })
  }
  return records.sort(
    (left, right) =>
      right.lastObservedAt - left.lastObservedAt ||
      left.hostname.localeCompare(right.hostname) ||
      left.port - right.port ||
      left.protocol.localeCompare(right.protocol)
  )
}

class NotebookNetworkDnsEvidenceStore {
  private readonly now: () => number
  private readonly ttlMs: number
  private readonly maxEntries: number
  private readonly maxHistory: number
  private readonly refreshMs: number
  private records: NotebookNetworkDnsEvidenceRecord[] = []
  private loaded = false

  constructor(private readonly options: NotebookNetworkDnsEvidenceStoreOptions = {}) {
    this.now = options.now ?? Date.now
    this.ttlMs = options.ttlMs ?? DEFAULT_DNS_EVIDENCE_TTL_MS
    this.maxEntries = options.maxEntries ?? DEFAULT_DNS_EVIDENCE_MAX_ENTRIES
    this.maxHistory = options.maxHistory ?? DEFAULT_DNS_EVIDENCE_MAX_HISTORY
    this.refreshMs = options.refreshMs ?? DEFAULT_DNS_EVIDENCE_REFRESH_MS
  }

  list(): readonly NotebookNetworkDnsEvidenceRecord[] {
    this.load()
    this.pruneExpired()
    return this.records.map((record) => structuredClone(record))
  }

  record(
    decision: NotebookNetworkDestinationDecision
  ): NotebookNetworkDnsEvidenceRecord | undefined {
    this.load()
    this.pruneExpired()
    const hostname = normalizeNetworkHostname(decision.hostname)
    if (
      !hostname ||
      !Number.isInteger(decision.port) ||
      decision.port < 1 ||
      decision.port > 65_535 ||
      !PROTOCOLS.has(decision.protocol)
    ) {
      return undefined
    }
    const addresses = normalizeAddresses(decision.addresses) ?? []
    const reason = normalizeReason(decision.reason)
    const source = normalizeSource(decision.source)
    const now = this.now()
    const key = `${decision.protocol}://${hostname}:${decision.port}`
    const previous = this.records.find(
      (record) => `${record.protocol}://${record.hostname}:${record.port}` === key
    )
    const addressesChanged = previous ? !sameAddresses(previous.addresses, addresses) : false
    const decisionChanged =
      !previous ||
      previous.outcome !== decision.outcome ||
      previous.policyDecision !== decision.verdict ||
      previous.decisionSource !== decision.decisionSource ||
      previous.dns !== decision.dns ||
      previous.source !== source ||
      previous.reason !== reason
    const refreshDue = !previous || now - previous.lastObservedAt >= this.refreshMs
    if (previous && !addressesChanged && !decisionChanged && !refreshDue) {
      return undefined
    }
    const previousAddresses = addressesChanged
      ? (previous?.addresses ?? [])
      : (previous?.previousAddresses ?? [])
    const historyEntry: NotebookNetworkDnsEvidenceHistoryEntry = {
      observedAt: now,
      addresses,
      previousAddresses,
      changed: addressesChanged,
      policyDecision: decision.verdict,
      outcome: decision.outcome,
      decisionSource: decision.decisionSource,
      ...(source ? { source } : {}),
      ...(reason ? { reason } : {})
    }
    const shouldAppendHistory =
      !previous || addressesChanged || decisionChanged || previous.history.length === 0
    const history = shouldAppendHistory
      ? [...(previous?.history ?? []), historyEntry].slice(-this.maxHistory)
      : previous.history
    const nextRecord: NotebookNetworkDnsEvidenceRecord = Object.freeze({
      hostname,
      port: decision.port,
      protocol: decision.protocol,
      addresses,
      previousAddresses,
      changed: addressesChanged,
      dns: decision.dns,
      policyDecision: decision.verdict,
      outcome: decision.outcome,
      decisionSource: decision.decisionSource,
      ...(source ? { source } : {}),
      ...(reason ? { reason } : {}),
      firstObservedAt: previous?.firstObservedAt ?? now,
      lastObservedAt: now,
      expiresAt: now + this.ttlMs,
      changeCount: (previous?.changeCount ?? 0) + (addressesChanged ? 1 : 0),
      history
    })
    const next = [
      ...this.records.filter(
        (record) => `${record.protocol}://${record.hostname}:${record.port}` !== key
      ),
      nextRecord
    ]
      .sort(
        (left, right) =>
          right.lastObservedAt - left.lastObservedAt ||
          left.hostname.localeCompare(right.hostname) ||
          left.port - right.port ||
          left.protocol.localeCompare(right.protocol)
      )
      .slice(0, this.maxEntries)
    this.commit(next)
    return structuredClone(nextRecord)
  }

  private load(): void {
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
        this.records = []
        return
      }
      this.records = normalizeNotebookNetworkDnsEvidenceRecords(
        (input as { records?: unknown }).records,
        this.maxHistory
      ).slice(0, this.maxEntries)
      this.pruneExpired()
    } catch {
      // Corrupt audit state must not influence authorization or crash the sandbox.
      this.records = []
    }
  }

  private pruneExpired(): void {
    const now = this.now()
    const next = this.records.filter((record) => record.expiresAt > now)
    if (next.length !== this.records.length) {
      this.records = next
      try {
        this.commit(next)
      } catch {
        // Expiry cleanup is best-effort; the in-memory view remains pruned.
      }
    }
  }

  private commit(next: readonly NotebookNetworkDnsEvidenceRecord[]): void {
    const normalized = normalizeNotebookNetworkDnsEvidenceRecords(next, this.maxHistory)
    if (normalized.length !== next.length) {
      throw new Error('Invalid Notebook DNS evidence record.')
    }
    const path = this.options.path
    if (path) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      const temporary = `${path}.${randomUUID()}.tmp`
      try {
        writeFileSync(
          temporary,
          `${JSON.stringify({ version: 1, records: normalized }, null, 2)}\n`,
          { encoding: 'utf8', mode: 0o600 }
        )
        renameSync(temporary, path)
      } catch (error) {
        rmSync(temporary, { force: true })
        throw error
      }
    }
    this.records = normalized
  }
}

export {
  DEFAULT_DNS_EVIDENCE_MAX_ENTRIES,
  DEFAULT_DNS_EVIDENCE_MAX_HISTORY,
  DEFAULT_DNS_EVIDENCE_REFRESH_MS,
  DEFAULT_DNS_EVIDENCE_TTL_MS,
  NotebookNetworkDnsEvidenceStore
}
export type {
  DecisionReasonSource,
  DecisionSource,
  DnsLookupOutcome,
  DnsProtocol,
  FinalOutcome,
  NotebookNetworkDnsEvidenceStoreOptions,
  PolicyDecision
}

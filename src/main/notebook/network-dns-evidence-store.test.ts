import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'
import type { NotebookNetworkDestinationDecision } from '@aipoch/notebook-network-sandbox'

import { NotebookNetworkDnsEvidenceStore } from './network-dns-evidence-store'

const fixtureDirectories: string[] = []
afterEach(async () => {
  await Promise.all(fixtureDirectories.splice(0).map((path) => rm(path, { recursive: true })))
})

const decision = (
  overrides: Partial<NotebookNetworkDestinationDecision> = {}
): NotebookNetworkDestinationDecision => ({
  hostname: 'gateway.example',
  port: 8080,
  protocol: 'http',
  addresses: ['93.184.216.34'],
  dns: 'resolved',
  verdict: 'allow',
  source: 'shared-http',
  outcome: 'allow',
  decisionSource: 'policy',
  ...overrides
})

describe('NotebookNetworkDnsEvidenceStore', () => {
  it('persists, deduplicates, and reloads bounded destination evidence', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-dns-evidence-'))
    fixtureDirectories.push(root)
    const path = join(root, 'notebook-network-dns-evidence.json')
    let now = 1_000
    const store = new NotebookNetworkDnsEvidenceStore({
      path,
      now: () => now,
      ttlMs: 10_000,
      refreshMs: 5_000
    })
    const first = store.record(decision())
    expect(first).toMatchObject({
      hostname: 'gateway.example',
      port: 8080,
      protocol: 'http',
      addresses: ['93.184.216.34'],
      changed: false,
      outcome: 'allow',
      history: [expect.objectContaining({ changed: false })]
    })
    expect(store.record(decision())).toBeUndefined()
    now = 2_000
    expect(
      store.record(
        decision({
          addresses: ['93.184.216.35'],
          reason: 'dns answer rotated'
        })
      )
    ).toMatchObject({
      addresses: ['93.184.216.35'],
      previousAddresses: ['93.184.216.34'],
      changed: true,
      changeCount: 1,
      history: [
        expect.objectContaining({ addresses: ['93.184.216.34'] }),
        expect.objectContaining({
          addresses: ['93.184.216.35'],
          previousAddresses: ['93.184.216.34'],
          changed: true
        })
      ]
    })

    const reloaded = new NotebookNetworkDnsEvidenceStore({ path, now: () => now })
    expect(reloaded.list()).toHaveLength(1)
    expect(reloaded.list()[0]).toMatchObject({
      addresses: ['93.184.216.35'],
      previousAddresses: ['93.184.216.34'],
      changeCount: 1
    })
    const stored = JSON.parse(await readFile(path, 'utf8')) as {
      version: number
      records: Array<Record<string, unknown>>
    }
    expect(stored.version).toBe(1)
    expect(JSON.stringify(stored)).not.toContain('command')
    expect(JSON.stringify(stored)).not.toContain('path')
  })

  it('records DNS failure and decision changes without widening the addresses', async () => {
    let now = 500
    const store = new NotebookNetworkDnsEvidenceStore({ now: () => now, refreshMs: 60_000 })
    store.record(decision())
    now = 600
    expect(
      store.record(
        decision({
          addresses: [],
          dns: 'failed',
          verdict: 'deny',
          source: 'denied',
          outcome: 'deny',
          decisionSource: 'policy',
          reason: 'host did not resolve'
        })
      )
    ).toMatchObject({
      addresses: [],
      previousAddresses: ['93.184.216.34'],
      changed: true,
      dns: 'failed',
      policyDecision: 'deny',
      outcome: 'deny',
      changeCount: 1
    })
  })

  it('prunes expired records and caps the number of retained targets', async () => {
    let now = 1_000
    const store = new NotebookNetworkDnsEvidenceStore({
      now: () => now,
      ttlMs: 1_000,
      maxEntries: 2,
      refreshMs: 100
    })
    store.record(decision({ hostname: 'one.example' }))
    now = 1_100
    store.record(decision({ hostname: 'two.example' }))
    now = 1_200
    store.record(decision({ hostname: 'three.example' }))
    expect(
      store
        .list()
        .map(({ hostname }) => hostname)
        .sort()
    ).toEqual(['three.example', 'two.example'])
    now = 3_000
    expect(store.list()).toEqual([])
  })

  it('fails safe on corrupt persisted state and never records credentials or commands', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-dns-evidence-corrupt-'))
    fixtureDirectories.push(root)
    const path = join(root, 'notebook-network-dns-evidence.json')
    await writeFile(path, '{not valid json', 'utf8')
    const store = new NotebookNetworkDnsEvidenceStore({ path, now: () => 1_000 })
    expect(store.list()).toEqual([])
    const record = store.record(
      decision({
        hostname: 'gateway.example',
        reason: 'line one\nline two'
      })
    )
    expect(record?.reason).toBeUndefined()
    expect(JSON.stringify(store.list())).not.toContain('line one')
  })
})

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import type { NotebookPendingNetworkApproval } from '../../shared/notebook-network-settings'
import { NotebookNetworkApprovalStore } from './network-approval-store'

const directories: string[] = []

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

const approval = (
  overrides: Partial<NotebookPendingNetworkApproval> = {}
): NotebookPendingNetworkApproval => ({
  version: 1,
  kind: 'notebook-network',
  requestId: 'approval-1',
  state: 'pending',
  sessionId: 'session-1',
  projectId: 'project-1',
  hostname: 'data.example.org',
  port: 443,
  protocol: 'https',
  runtime: 'python',
  commandFingerprint: 'a'.repeat(64),
  commandSummary: 'python data.example.org',
  executionId: 'execution-1',
  agentFrameId: 'root-frame',
  messageBranchId: 'branch-1',
  promptMessageId: 'prompt-1',
  createdAt: 1_000,
  expiresAt: 61_000,
  ...overrides
})

const temporaryPath = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'soma-network-approvals-'))
  directories.push(directory)
  return join(directory, 'approvals.json')
}

describe('NotebookNetworkApprovalStore', () => {
  it('persists continuing approvals and consumes one-time authority once across reload', async () => {
    const path = await temporaryPath()
    const first = new NotebookNetworkApprovalStore({ path, now: () => 2_000 })
    first.upsert(approval({ state: 'continuing', decision: 'allow-once' }))

    const parsed = JSON.parse(await readFile(path, 'utf8')) as {
      approvals: NotebookPendingNetworkApproval[]
    }
    expect(parsed.approvals).toEqual([approval({ state: 'continuing', decision: 'allow-once' })])

    const second = new NotebookNetworkApprovalStore({ path, now: () => 2_000 })
    const consumed = second.consumeMany(
      (entry) => entry.decision === 'allow-once' && entry.commandFingerprint === 'a'.repeat(64)
    )
    expect(consumed).toEqual([approval({ state: 'continuing', decision: 'allow-once' })])

    const third = new NotebookNetworkApprovalStore({ path, now: () => 2_000 })
    expect(third.list()).toEqual([])
  })

  it('drops expired records before exposing authority', async () => {
    let now = 2_000
    const path = await temporaryPath()
    const store = new NotebookNetworkApprovalStore({ path, now: () => now })
    store.upsert(approval({ expiresAt: 3_000 }))
    now = 3_001

    expect(store.list()).toEqual([])
    expect(store.consumeMany(() => true)).toEqual([])
  })

  it('fails closed when the persisted document is corrupt', async () => {
    const path = await temporaryPath()
    await writeFile(path, '{not-json', 'utf8')
    const store = new NotebookNetworkApprovalStore({ path })

    expect(store.list()).toEqual([])
    expect(store.find(() => true)).toBeUndefined()
  })
})

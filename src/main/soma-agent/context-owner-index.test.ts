import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { AgentCheckpoint, AgentStore, PendingTool } from '@aipoch/agent-harness'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { openSomaAgentContextOwnerIndex } from './context-owner-index'

const cleanup: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close()
})

const FIRST = '11111111-1111-4111-8111-111111111111'
const SECOND = '22222222-2222-4222-8222-222222222222'

describe('Soma Agent context owner index', () => {
  it('inherits unverified effects from predecessor contexts under the same owner', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-agent-owner-index-'))
    cleanup.push(() => rm(directory, { recursive: true, force: true }))
    await mkdir(directory, { recursive: true })
    const owner = { projectId: 'project-1', sessionId: 'app-session-1' }
    for (const sessionId of [FIRST, SECOND]) {
      await writeFile(
        join(directory, `${sessionId}.json`),
        JSON.stringify({ cwd: directory, owner })
      )
    }
    const pending: PendingTool = {
      invocationId: 'message-1/call-1',
      call: { id: 'call-1', name: 'mcp__notebook__execute', arguments: { code: 'x <- 1' } },
      status: 'started'
    }
    const checkpoint = {
      version: 1,
      sessionId: FIRST,
      revision: 1,
      messages: [],
      compactions: [],
      requests: [],
      pending: [pending]
    } satisfies AgentCheckpoint
    const store = {
      load: vi.fn(async (sessionId: string) => (sessionId === FIRST ? checkpoint : undefined)),
      commit: vi.fn(async () => true)
    } satisfies AgentStore

    const index = await openSomaAgentContextOwnerIndex(directory, owner, store)
    await index.register(SECOND)

    expect(await index.deferredTools(SECOND)).toEqual([
      {
        ...pending,
        status: 'unknown'
      }
    ])
  })
})

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { SomaAgentToolReceipts } from './tool-receipts'

const directories: string[] = []

const fixture = async (): Promise<{
  root: string
  receipts: SomaAgentToolReceipts
}> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-agent-receipts-'))
  directories.push(root)
  return { root, receipts: new SomaAgentToolReceipts(root) }
}

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true })
  }
})

const query = {
  invocationId: 'message-1/call-1',
  name: 'append',
  arguments: { value: 7 }
}

const result = {
  content: [{ type: 'text' as const, text: 'recorded:7' }]
}

describe('SomaAgentToolReceipts', () => {
  it('persists one immutable completion across helper restarts', async () => {
    const { root, receipts } = await fixture()
    expect(await receipts.read('session-1', query)).toEqual({ status: 'unknown' })

    await receipts.begin('session-1', query)
    expect(await receipts.read('session-1', query)).toEqual({ status: 'unknown' })

    await receipts.complete('session-1', query, result)
    const reopened = new SomaAgentToolReceipts(root)
    expect(await reopened.read('session-1', query)).toEqual({
      status: 'completed',
      result
    })

    await expect(receipts.begin('session-1', query)).rejects.toMatchObject({ code: 'EEXIST' })
    await expect(receipts.complete('session-1', query, result)).resolves.toBeUndefined()
    await expect(
      receipts.complete('session-1', query, {
        content: [{ type: 'text', text: 'conflicting result' }]
      })
    ).rejects.toThrow('result already committed')
  })

  it('rejects identity mismatches and permanently deleted scopes', async () => {
    const { receipts } = await fixture()
    await receipts.begin('session-1', query)
    await receipts.complete('session-1', query, result)

    await expect(
      receipts.read('session-1', {
        ...query,
        arguments: { value: 8 }
      })
    ).rejects.toThrow('identity mismatch')

    await receipts.deleteScope('session-1')
    await expect(receipts.read('session-1', query)).rejects.toThrow('permanently deleted')
    await expect(receipts.begin('session-1', query)).rejects.toThrow('permanently deleted')
  })

  it('rejects a completed result that exceeds the receipt budget', async () => {
    const { receipts } = await fixture()
    await receipts.begin('session-1', query)
    await expect(
      receipts.complete('session-1', query, {
        content: [{ type: 'text', text: 'x'.repeat(32 * 1024 * 1024 + 1) }]
      })
    ).rejects.toThrow('exceeds storage budget')
  })
})

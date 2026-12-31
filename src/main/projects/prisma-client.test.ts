import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createProjectDbClient } from './prisma-client'

let storageRoot: string | undefined
let client: ReturnType<typeof createProjectDbClient> | undefined

afterEach(async () => {
  await client?.$disconnect()
  client = undefined
  if (storageRoot) {
    await rm(storageRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    storageRoot = undefined
  }
})

describe('project database transaction defaults', () => {
  it('keeps an interactive transaction alive past the old five-second default', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-project-transaction-'))
    client = createProjectDbClient(storageRoot)

    const result = await client.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT 1`
      await new Promise((resolve) => setTimeout(resolve, 6_500))
      return transaction.$queryRaw<Array<{ value: number }>>`SELECT 2 AS value`
    })

    expect(result).toHaveLength(1)
    expect(Number(result[0]?.value)).toBe(2)
  }, 20_000)

  it('keeps the client timeout when a caller overrides only maxWait', async () => {
    storageRoot = await mkdtemp(join(tmpdir(), 'soma-project-transaction-'))
    client = createProjectDbClient(storageRoot)

    const result = await client.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`SELECT 1`
        await new Promise((resolve) => setTimeout(resolve, 6_500))
        return transaction.$queryRaw<Array<{ value: number }>>`SELECT 3 AS value`
      },
      { maxWait: 30_000 }
    )

    expect(result).toHaveLength(1)
    expect(Number(result[0]?.value)).toBe(3)
  }, 20_000)
})

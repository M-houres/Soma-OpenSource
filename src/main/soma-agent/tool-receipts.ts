import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'

export const SOMA_AGENT_TOOL_RECEIPTS = 'soma-agent/tool-receipts'
export const SOMA_AGENT_INVOCATION = 'soma-agent/invocation'

export const somaAgentReceiptQuerySchema = z
  .object({
    invocationId: z.string().min(1).max(512),
    name: z.string().min(1).max(64),
    arguments: z.record(z.string(), z.unknown())
  })
  .strict()

export const somaAgentReceiptResponseSchema = z
  .object({
    status: z.enum(['unknown', 'completed']),
    result: CallToolResultSchema.optional()
  })
  .strict()

export type SomaAgentReceiptQuery = z.infer<typeof somaAgentReceiptQuerySchema>

const RECEIPT_BYTES = 32 * 1024 * 1024
const completionWrites = new Map<string, Promise<void>>()

const hash = (value: string): string => createHash('sha256').update(value).digest('hex')

const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
            .map(([key, item]) => [key, canonical(item)])
        )
      : value

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT'

/**
 * Helper-owned evidence for side effects executed by Soma Agent MCP tools.
 *
 * A completed receipt is immutable and survives ACP helper replacement. A started receipt without
 * a completed result is intentionally not replayable. Tool results can contain sensitive data,
 * so files stay under the per-user Soma Agent storage directory with owner-only permissions.
 */
export class SomaAgentToolReceipts {
  constructor(private readonly directory: string) {}

  private async assertActive(scope: string): Promise<void> {
    try {
      await stat(join(this.directory, hash(scope), 'deleted'))
    } catch (error) {
      if (missing(error)) return
      throw error
    }
    throw new Error('Soma Agent tool receipt scope was permanently deleted')
  }

  async deleteScope(scope: string): Promise<void> {
    const directory = join(this.directory, hash(scope))
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await this.publish(directory, 'deleted', true)
    for (const name of await readdir(directory)) {
      if (name !== 'deleted') await rm(join(directory, name), { recursive: true, force: true })
    }
  }

  private location(
    scope: string,
    query: SomaAgentReceiptQuery
  ): { directory: string; fingerprint: string } {
    somaAgentReceiptQuerySchema.parse(query)
    return {
      directory: join(this.directory, hash(scope), hash(query.invocationId)),
      fingerprint: hash(JSON.stringify([query.name, canonical(query.arguments)]))
    }
  }

  private async publish(
    directory: string,
    name: string,
    value: unknown,
    signal?: AbortSignal
  ): Promise<void> {
    const serialized = JSON.stringify(value)
    if (Buffer.byteLength(serialized) > RECEIPT_BYTES) {
      throw new Error('Soma Agent tool receipt exceeds storage budget')
    }
    const temporary = join(directory, `${randomUUID()}.tmp`)
    try {
      const file = await open(temporary, 'wx', 0o600)
      try {
        await file.writeFile(serialized)
        await file.sync()
      } finally {
        await file.close()
      }
      signal?.throwIfAborted()
      await rename(temporary, join(directory, name))
      if (process.platform !== 'win32') {
        const handle = await open(directory, 'r')
        try {
          await handle.sync()
        } finally {
          await handle.close()
        }
      }
    } finally {
      await rm(temporary, { force: true })
    }
  }

  async begin(scope: string, query: SomaAgentReceiptQuery): Promise<void> {
    const ownedQuery = somaAgentReceiptQuerySchema.parse(structuredClone(query))
    const { directory, fingerprint } = this.location(scope, ownedQuery)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await this.assertActive(scope)
    // Exclusive claim survives helper death. Neither duplicate calls nor interrupted writes replay.
    const claim = await open(join(directory, 'claim'), 'wx', 0o600)
    await claim.close()
    await this.publish(directory, 'started.json', { fingerprint })
  }

  async complete(
    scope: string,
    query: SomaAgentReceiptQuery,
    result: unknown,
    signal?: AbortSignal
  ): Promise<void> {
    const ownedQuery = somaAgentReceiptQuerySchema.parse(structuredClone(query))
    const ownedResult = CallToolResultSchema.parse(structuredClone(result))
    const { directory, fingerprint } = this.location(scope, ownedQuery)
    const key = resolve(directory)
    const previous = completionWrites.get(key) ?? Promise.resolve()
    const pending = previous
      .catch(() => undefined)
      .then(async () => {
        await this.assertActive(scope)
        const started = JSON.parse(await readFile(join(directory, 'started.json'), 'utf8')) as {
          fingerprint?: unknown
        }
        if (started.fingerprint !== fingerprint) {
          throw new Error('Soma Agent tool receipt identity mismatch')
        }
        const existing = await this.read(scope, ownedQuery)
        if (existing.status === 'completed') {
          if (
            JSON.stringify(canonical(existing.result)) !== JSON.stringify(canonical(ownedResult))
          ) {
            throw new Error('Soma Agent tool receipt result already committed')
          }
          return
        }
        await this.publish(directory, 'result.json', { fingerprint, result: ownedResult }, signal)
      })
    completionWrites.set(key, pending)
    try {
      await pending
    } finally {
      if (completionWrites.get(key) === pending) completionWrites.delete(key)
    }
  }

  async read(
    scope: string,
    query: SomaAgentReceiptQuery
  ): Promise<z.infer<typeof somaAgentReceiptResponseSchema>> {
    const ownedQuery = somaAgentReceiptQuerySchema.parse(structuredClone(query))
    await this.assertActive(scope)
    const { directory, fingerprint } = this.location(scope, ownedQuery)
    const path = join(directory, 'result.json')
    try {
      if ((await stat(path)).size > RECEIPT_BYTES) {
        throw new Error('Soma Agent tool receipt exceeds storage budget')
      }
      const saved = JSON.parse(await readFile(path, 'utf8')) as {
        fingerprint?: unknown
        result?: unknown
      }
      if (saved.fingerprint !== fingerprint) {
        throw new Error('Soma Agent tool receipt identity mismatch')
      }
      return {
        status: 'completed',
        result: CallToolResultSchema.parse(saved.result)
      }
    } catch (error) {
      if (missing(error)) return { status: 'unknown' }
      throw error
    }
  }
}

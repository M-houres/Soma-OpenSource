import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  verifyMarketplaceRevocations,
  type MarketplaceRevocations,
  type MarketplaceTrust
} from './protocol'

const cacheSchema = z.strictObject({
  schema_version: z.literal(1),
  revocations: z.string().min(1).max(4 * 1024 * 1024),
  signature: z.string().min(1).max(4096)
})

export type VerifiedMarketplaceRevocationCache = {
  document: MarketplaceRevocations
  bytes: Uint8Array
  signature: Uint8Array
}

export interface MarketplaceRevocationCache {
  read(trust: MarketplaceTrust): Promise<VerifiedMarketplaceRevocationCache | null>
  write(trust: MarketplaceTrust, bytes: Uint8Array, signature: Uint8Array): Promise<void>
}

// Only the exact signed pair that reached verification is persisted. A malformed, truncated or
// differently-keyed cache is removed before it can influence a task boundary.
export class FileMarketplaceRevocationCache implements MarketplaceRevocationCache {
  private readonly file: string

  constructor(private readonly directory: string) {
    this.file = join(directory, 'revocations.json')
  }

  async read(trust: MarketplaceTrust): Promise<VerifiedMarketplaceRevocationCache | null> {
    try {
      const record = cacheSchema.parse(JSON.parse(await readFile(this.file, 'utf8')))
      const bytes = Buffer.from(record.revocations, 'utf8')
      const signature = Buffer.from(record.signature, 'utf8')
      return {
        document: verifyMarketplaceRevocations(bytes, signature, trust),
        bytes,
        signature
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        await rm(this.file, { force: true }).catch(() => undefined)
      return null
    }
  }

  async write(
    trust: MarketplaceTrust,
    bytes: Uint8Array,
    signature: Uint8Array
  ): Promise<void> {
    verifyMarketplaceRevocations(bytes, signature, trust)
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const temporary = join(this.directory, `.revocations-${randomUUID()}.tmp`)
    const record = cacheSchema.parse({
      schema_version: 1,
      revocations: Buffer.from(bytes).toString('utf8'),
      signature: Buffer.from(signature).toString('utf8')
    })
    try {
      await writeFile(temporary, JSON.stringify(record), { encoding: 'utf8', mode: 0o600 })
      await rm(this.file, { force: true })
      await rename(temporary, this.file)
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined)
    }
  }
}

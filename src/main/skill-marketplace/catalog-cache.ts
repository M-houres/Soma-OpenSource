import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { verifyMarketplaceRoot, type MarketplaceRoot, type MarketplaceTrust } from './protocol'

const cacheSchema = z.strictObject({
  schema_version: z.literal(1),
  catalog: z.string().min(1).max(4 * 1024 * 1024),
  signature: z.string().min(1).max(4096)
})

export type VerifiedMarketplaceCatalogCache = {
  root: MarketplaceRoot
  bytes: Uint8Array
  signature: Uint8Array
}

export interface MarketplaceCatalogCache {
  read(trust: MarketplaceTrust): Promise<VerifiedMarketplaceCatalogCache | null>
  write(trust: MarketplaceTrust, bytes: Uint8Array, signature: Uint8Array): Promise<void>
}

// Persists only the exact signed root/signature pair that already passed verification. A corrupt,
// truncated or differently-keyed cache is discarded and never promoted to current catalog state.
export class FileMarketplaceCatalogCache implements MarketplaceCatalogCache {
  private readonly file: string

  constructor(private readonly directory: string) {
    this.file = join(directory, 'catalog.json')
  }

  async read(trust: MarketplaceTrust): Promise<VerifiedMarketplaceCatalogCache | null> {
    try {
      const record = cacheSchema.parse(JSON.parse(await readFile(this.file, 'utf8')))
      const bytes = Buffer.from(record.catalog, 'utf8')
      const signature = Buffer.from(record.signature, 'utf8')
      return { root: verifyMarketplaceRoot(bytes, signature, trust), bytes, signature }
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
    // Verify again at the persistence boundary so callers cannot cache unverified bytes.
    verifyMarketplaceRoot(bytes, signature, trust)
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const temporary = join(this.directory, `.catalog-${randomUUID()}.tmp`)
    const record = cacheSchema.parse({
      schema_version: 1,
      catalog: Buffer.from(bytes).toString('utf8'),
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

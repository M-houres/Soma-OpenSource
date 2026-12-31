import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

import type { MarketplaceTrust } from '../skill-marketplace/protocol'
import {
  verifyConnectorCatalog,
  verifyConnectorRevocations,
  type ConnectorCatalogDocument,
  type ConnectorRevocationDocument
} from './catalog-protocol'

const cacheSchema = z.strictObject({
  schema_version: z.literal(1),
  content: z.string().min(1).max(4 * 1024 * 1024),
  signature: z.string().min(1).max(4096)
})

export type VerifiedConnectorCatalogCache = Readonly<{
  document: ConnectorCatalogDocument
  bytes: Uint8Array
  signature: Uint8Array
}>

export type VerifiedConnectorRevocationCache = Readonly<{
  document: ConnectorRevocationDocument
  bytes: Uint8Array
  signature: Uint8Array
}>

export interface ConnectorCatalogCache {
  readCatalog(trust: MarketplaceTrust): Promise<VerifiedConnectorCatalogCache | null>
  writeCatalog(trust: MarketplaceTrust, bytes: Uint8Array, signature: Uint8Array): Promise<void>
  readRevocations(trust: MarketplaceTrust): Promise<VerifiedConnectorRevocationCache | null>
  writeRevocations(trust: MarketplaceTrust, bytes: Uint8Array, signature: Uint8Array): Promise<void>
}

type CachedFile = 'catalog' | 'revocations'

// Persist only the exact signed pair that passed verification. Corrupt or differently-signed files
// are removed before they can influence a task boundary.
export class FileConnectorCatalogCache implements ConnectorCatalogCache {
  constructor(private readonly directory: string) {}

  private path(kind: CachedFile): string {
    return join(this.directory, `${kind}.json`)
  }

  private async read(
    kind: CachedFile,
    verify: (bytes: Uint8Array, signature: Uint8Array) => unknown
  ): Promise<{ bytes: Uint8Array; signature: Uint8Array } | null> {
    const file = this.path(kind)
    try {
      const record = cacheSchema.parse(JSON.parse(await readFile(file, 'utf8')))
      const bytes = Buffer.from(record.content, 'utf8')
      const signature = Buffer.from(record.signature, 'utf8')
      verify(bytes, signature)
      return { bytes, signature }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        await rm(file, { force: true }).catch(() => undefined)
      return null
    }
  }

  private async write(
    kind: CachedFile,
    verify: (bytes: Uint8Array, signature: Uint8Array) => unknown,
    bytes: Uint8Array,
    signature: Uint8Array
  ): Promise<void> {
    verify(bytes, signature)
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const target = this.path(kind)
    const temporary = join(this.directory, `.${kind}-${randomUUID()}.tmp`)
    try {
      await writeFile(
        temporary,
        JSON.stringify({
          schema_version: 1,
          content: Buffer.from(bytes).toString('utf8'),
          signature: Buffer.from(signature).toString('utf8')
        }),
        { encoding: 'utf8', mode: 0o600 }
      )
      await rm(target, { force: true })
      await rename(temporary, target)
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined)
    }
  }

  async readCatalog(trust: MarketplaceTrust): Promise<VerifiedConnectorCatalogCache | null> {
    const pair = await this.read(
      'catalog',
      (bytes, signature) => verifyConnectorCatalog(bytes, signature, trust)
    )
    return pair
      ? {
          document: verifyConnectorCatalog(pair.bytes, pair.signature, trust),
          bytes: pair.bytes,
          signature: pair.signature
        }
      : null
  }

  async writeCatalog(
    trust: MarketplaceTrust,
    bytes: Uint8Array,
    signature: Uint8Array
  ): Promise<void> {
    await this.write(
      'catalog',
      (catalog, catalogSignature) => verifyConnectorCatalog(catalog, catalogSignature, trust),
      bytes,
      signature
    )
  }

  async readRevocations(
    trust: MarketplaceTrust
  ): Promise<VerifiedConnectorRevocationCache | null> {
    const pair = await this.read(
      'revocations',
      (bytes, signature) => verifyConnectorRevocations(bytes, signature, trust)
    )
    return pair
      ? {
          document: verifyConnectorRevocations(pair.bytes, pair.signature, trust),
          bytes: pair.bytes,
          signature: pair.signature
        }
      : null
  }

  async writeRevocations(
    trust: MarketplaceTrust,
    bytes: Uint8Array,
    signature: Uint8Array
  ): Promise<void> {
    await this.write(
      'revocations',
      (revocations, revocationSignature) =>
        verifyConnectorRevocations(revocations, revocationSignature, trust),
      bytes,
      signature
    )
  }
}

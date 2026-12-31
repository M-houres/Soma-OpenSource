import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { SomaResourceCatalog } from '../../shared/soma-resource-catalog'
import { verifySomaResourceCatalog } from './resource-catalog-verification'

const CACHE_FILE = 'soma-resource-catalog.cache.json'

const isMissingFile = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'

type VerificationOptions = {
  publicKey?: string
  keyId?: string
}

/**
 * Stores the last hosted resource catalog that passed signature and host-version checks.
 *
 * The cache is deliberately not a trust boundary: it is reread through the same verifier used for
 * the network response, so a modified or downgraded cache can never widen what this client accepts.
 */
export class SomaResourceCatalogCache {
  constructor(
    private readonly directory: string,
    private readonly verificationOptions: VerificationOptions = {}
  ) {}

  private get path(): string {
    return join(this.directory, CACHE_FILE)
  }

  async read(hostVersion: string): Promise<SomaResourceCatalog | undefined> {
    let contents: string
    try {
      const metadata = await lstat(this.path)
      if (!metadata.isFile() || metadata.isSymbolicLink()) return undefined
      contents = await readFile(this.path, 'utf8')
    } catch (error) {
      if (isMissingFile(error)) return undefined
      return undefined
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(contents)
    } catch {
      await this.clear().catch(() => undefined)
      return undefined
    }

    const catalog = verifySomaResourceCatalog(parsed, hostVersion, this.verificationOptions)
    if (!catalog) {
      await this.clear().catch(() => undefined)
      return undefined
    }
    return catalog
  }

  async write(catalog: SomaResourceCatalog, hostVersion: string): Promise<void> {
    if (!verifySomaResourceCatalog(catalog, hostVersion, this.verificationOptions)) {
      throw new Error('Refusing to cache an unverified Soma resource catalog.')
    }
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const temporaryPath = `${this.path}.${process.pid}.${randomUUID()}.part`
    try {
      await writeFile(temporaryPath, JSON.stringify(catalog), {
        encoding: 'utf8',
        mode: 0o600
      })
      await rename(temporaryPath, this.path)
    } finally {
      await rm(temporaryPath, { force: true }).catch(() => undefined)
    }
  }

  async clear(): Promise<void> {
    await rm(this.path, { force: true })
  }
}

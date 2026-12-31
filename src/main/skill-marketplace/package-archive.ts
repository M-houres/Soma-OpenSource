import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import { z } from 'zod'
import type { FetchedSkillFile } from '@aipoch/skills/sources'
import { marketplaceContentDigest, marketplaceReceiptSchema, type MarketplacePackage } from './package'

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)
const archiveSchema = z.strictObject({
  schema_version: z.literal(1),
  receipt: marketplaceReceiptSchema.omit({ installedContentSha256: true }),
  files: z
    .array(
      z.strictObject({
        relativePath: z.string().min(1).max(4096),
        content: z.string()
      })
    )
    .min(1)
    .max(16384)
})
const KEEP_VERSIONS = 3

const versionParts = (version: string): bigint[] =>
  version.split('+')[0].split('.').map((part) => BigInt(part))

const compareVersions = (left: string, right: string): number => {
  const a = versionParts(left)
  const b = versionParts(right)
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const delta = (a[index] ?? 0n) - (b[index] ?? 0n)
    if (delta !== 0n) return delta > 0n ? 1 : -1
  }
  return left.localeCompare(right)
}

export interface MarketplacePackageArchive {
  save(pkg: MarketplacePackage): Promise<void>
  read(id: string, version: string): Promise<MarketplacePackage | null>
  previousVersion(id: string, currentVersion: string): Promise<string | undefined>
}

// Package archives are local rollback inputs only. They are never treated as catalog authority;
// reads still revalidate the receipt, id/version and content digest before any filesystem write.
export class FileMarketplacePackageArchive implements MarketplacePackageArchive {
  constructor(private readonly directory: string) {}

  private packageDirectory(id: string): string {
    return join(this.directory, id)
  }

  private packageFile(id: string, version: string): string {
    return join(this.packageDirectory(id), `${version}.json.gz`)
  }

  async save(pkg: MarketplacePackage): Promise<void> {
    if (marketplaceContentDigest(pkg.files) !== pkg.receipt.contentSha256)
      throw new Error('Marketplace package content changed before archiving')
    const record = archiveSchema.parse({
      schema_version: 1,
      receipt: pkg.receipt,
      files: pkg.files.map((file) => ({
        relativePath: file.relativePath,
        content: file.content.toString('base64')
      }))
    })
    const directory = this.packageDirectory(pkg.receipt.id)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const file = this.packageFile(pkg.receipt.id, pkg.receipt.version)
    const temporary = join(directory, `.${pkg.receipt.version}-${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, await gzipAsync(Buffer.from(JSON.stringify(record))), {
        mode: 0o600
      })
      await rm(file, { force: true })
      await rename(temporary, file)
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined)
    }
    await this.prune(pkg.receipt.id)
  }

  async read(id: string, version: string): Promise<MarketplacePackage | null> {
    try {
      const bytes = await gunzipAsync(await readFile(this.packageFile(id, version)), {
        maxOutputLength: 96 * 1024 * 1024
      })
      const record = archiveSchema.parse(JSON.parse(bytes.toString('utf8')))
      if (record.receipt.id !== id || record.receipt.version !== version) return null
      const files: FetchedSkillFile[] = record.files.map((file) => ({
        relativePath: file.relativePath,
        content: Buffer.from(file.content, 'base64')
      }))
      if (marketplaceContentDigest(files) !== record.receipt.contentSha256) return null
      return { receipt: record.receipt, files }
    } catch {
      return null
    }
  }

  async previousVersion(id: string, currentVersion: string): Promise<string | undefined> {
    const versions = await this.versions(id)
    return versions
      .filter((version) => compareVersions(version, currentVersion) < 0)
      .sort((left, right) => compareVersions(right, left))[0]
  }

  private async versions(id: string): Promise<string[]> {
    try {
      return (await readdir(this.packageDirectory(id)))
        .filter((name) => name.endsWith('.json.gz') && !name.startsWith('.'))
        .map((name) => name.slice(0, -'.json.gz'.length))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
  }

  private async prune(id: string): Promise<void> {
    const versions = await this.versions(id)
    for (const version of versions
      .sort((left, right) => compareVersions(right, left))
      .slice(KEEP_VERSIONS)) {
      await rm(this.packageFile(id, version), { force: true }).catch(() => undefined)
    }
  }
}

#!/usr/bin/env node
// Verify a Soma marketplace catalog end to end.
//
//   npx tsx scripts/verify-soma-cloud-marketplace.mts --dir .artifacts/cloud-skills-publish-v2
//   npx tsx scripts/verify-soma-cloud-marketplace.mts --live
//
// The live mode downloads each unique shard once into a local cache and checks the
// signature chain, release descriptors and every package against the published catalog.

import { createHash } from 'node:crypto'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  verifyMarketplaceRoot,
  verifyMarketplaceIndex,
  verifyMarketplaceDetail,
  OFFICIAL_MARKETPLACE_TRUST
} from '../src/main/skill-marketplace/protocol.ts'
import { verifyMarketplacePackage } from '../src/main/skill-marketplace/package.ts'

const args = process.argv.slice(2)
const option = (name: string): string | undefined => {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}
const live = args.includes('--live')
const skipMissing = args.includes('--skip-missing')
const base = (option('--base') ?? 'https://soma.restin.top/skill-marketplace/v1/').replace(
  /\/?$/,
  '/'
)
const dir = path.resolve(option('--dir') ?? '.artifacts/cloud-skills-publish-v2')
const cache = path.resolve(option('--cache') ?? '.artifacts/cloud-verify-cache')
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

class Permanent extends Error {}

const get = async (relative: string, timeoutMs = 45000): Promise<Buffer> => {
  let lastError: unknown
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(base + relative, {
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs)
      })
      if (response.status === 429 || response.status >= 500)
        throw new Error(`${relative} -> HTTP ${response.status}`)
      if (!response.ok) throw new Permanent(`${relative} -> HTTP ${response.status}`)
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      if (error instanceof Permanent) throw error
      lastError = error
      await sleep(500 * 2 ** attempt + Math.floor(Math.random() * 500))
    }
  }
  throw lastError
}

const downloadShard = async (sha: string, artifactPath: string): Promise<void> => {
  const target = path.join(cache, `${sha}.zip`)
  if (existsSync(target) && sha256(readFileSync(target)) === sha) return
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch(base + artifactPath, {
        cache: 'no-store',
        signal: AbortSignal.timeout(900000)
      })
      if (!response.ok || !response.body)
        throw new Error(`${artifactPath} -> HTTP ${response.status}`)
      await pipeline(Readable.fromWeb(response.body as never), createWriteStream(target))
      if (sha256(readFileSync(target)) !== sha) throw new Error(`${sha}: digest mismatch`)
      return
    } catch (error) {
      rmSync(target, { force: true })
      if (attempt === 3) throw error
      await sleep(1000 * (attempt + 1))
    }
  }
}

const rootBytes = live
  ? await get('marketplace.json')
  : readFileSync(path.join(dir, 'marketplace.json'))
const signatureBytes = live
  ? await get('marketplace.json.sig')
  : readFileSync(path.join(dir, 'marketplace.json.sig'))
const root = verifyMarketplaceRoot(rootBytes, signatureBytes, OFFICIAL_MARKETPLACE_TRUST)
verifyMarketplaceIndex(
  live ? await get(root.release_index.path) : readFileSync(path.join(dir, root.release_index.path)),
  root
)
console.log(`[catalog] skills=${root.skills.length} revision=${root.revision}`)

const shards = new Map<string, { path: string; bytes: number }>()
for (const entry of root.skills)
  if (!shards.has(entry.artifact.sha256))
    shards.set(entry.artifact.sha256, { path: entry.artifact.path, bytes: entry.artifact.bytes })

if (live) {
  mkdirSync(cache, { recursive: true })
  const queue = [...shards.entries()].sort((a, b) => a[1].bytes - b[1].bytes)
  let done = 0
  let bytes = 0
  const worker = async (): Promise<void> => {
    for (;;) {
      const item = queue.shift()
      if (!item) return
      await downloadShard(item[0], item[1].path)
      done += 1
      bytes += item[1].bytes
      if (done % 50 === 0 || queue.length === 0)
        console.log(`[shards] ${done}/${shards.size} ${(bytes / 1048576).toFixed(0)}MB`)
    }
  }
  await Promise.all([worker(), worker(), worker()])
}

const failures: { id: string; error: string }[] = []
let descriptorsVerified = 0
let packagesVerified = 0
let skippedMissing = 0
let index = 0
for (const entry of root.skills) {
  index += 1
  const before = failures.length
  try {
    if (!live && skipMissing && !existsSync(path.join(dir, entry.release.path))) {
      skippedMissing += 1
      continue
    }
    const detail = verifyMarketplaceDetail(
      live ? await get(entry.release.path) : readFileSync(path.join(dir, entry.release.path)),
      entry
    )
    descriptorsVerified += 1
    const bytes = live
      ? readFileSync(path.join(cache, `${entry.artifact.sha256}.zip`))
      : readFileSync(path.join(dir, entry.artifact.path))
    verifyMarketplacePackage(bytes, entry.id, entry.artifact, detail.package)
    packagesVerified += 1
  } catch (error) {
    failures.push({ id: entry.id, error: (error as Error).message })
  }
  if (index % 100 === 0 || failures.length > before)
    console.log(
      `[packages] ${index}/${root.skills.length} ok=${packagesVerified} fail=${failures.length}`
    )
}

const summary = {
  mode: live ? 'live' : 'local',
  lifecycle: 'signed-marketplace-v1',
  skills: root.skills.length,
  descriptorsVerified,
  packagesVerified,
  skippedMissing,
  uniqueShards: shards.size,
  failureCount: failures.length,
  failures,
  revision: root.revision
}
writeFileSync(
  path.resolve(option('--report') ?? '.artifacts/verify-cloud-marketplace-report.json'),
  JSON.stringify(summary, null, 2) + '\n'
)
console.log(JSON.stringify(summary, null, 2))
process.exitCode =
  failures.length || packagesVerified + skippedMissing !== root.skills.length ? 1 : 0

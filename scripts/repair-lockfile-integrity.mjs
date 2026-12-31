/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Fill missing registry provenance in package-lock.json from the official npm registry.
// This does not change resolved versions. It refuses to write when any package cannot be
// verified, so a partial or invented integrity value never enters a release build.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const REGISTRY = 'https://registry.npmjs.org'
const CONCURRENCY = 12

const lockPath = resolve(process.argv[2] || 'package-lock.json')
const write = process.argv.includes('--write')

const packageNameFromPath = (key) => {
  const marker = 'node_modules/'
  const index = key.lastIndexOf(marker)
  if (index < 0) return null
  const value = key.slice(index + marker.length)
  return value.length > 0 ? value : null
}

const registryMetadataUrl = (name, version) =>
  `${REGISTRY}/${name.replace('/', '%2f')}/${encodeURIComponent(version)}`

const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
const missing = []
for (const [key, entry] of Object.entries(lock.packages ?? {})) {
  if (!key.startsWith('node_modules/') || !entry || entry.link || entry.dev) continue
  if (entry.integrity && entry.resolved) continue
  const name = packageNameFromPath(key)
  if (!name || !entry.version) continue
  missing.push({ key, name, version: entry.version })
}

if (missing.length === 0) {
  console.log('[lockfile-integrity] nothing to repair')
  process.exit(0)
}

const cache = new Map()
const fetchMetadata = async (name, version) => {
  const identity = `${name}@${version}`
  if (cache.has(identity)) return cache.get(identity)
  const promise = fetch(registryMetadataUrl(name, version), {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(20_000)
  }).then(async (response) => {
    if (!response.ok) throw new Error(`${identity}: HTTP ${response.status}`)
    const metadata = await response.json()
    const dist = metadata?.dist
    if (typeof dist?.tarball !== 'string' || typeof dist?.integrity !== 'string') {
      throw new Error(`${identity}: registry metadata has no tarball/integrity`)
    }
    return { resolved: dist.tarball, integrity: dist.integrity }
  })
  cache.set(identity, promise)
  return promise
}

const repaired = []
let cursor = 0
let failure = null
const worker = async () => {
  while (!failure && cursor < missing.length) {
    const item = missing[cursor++]
    try {
      const metadata = await fetchMetadata(item.name, item.version)
      repaired.push({ ...item, ...metadata })
    } catch (error) {
      failure = error
    }
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker))
if (failure) {
  console.error(`[lockfile-integrity] ${failure instanceof Error ? failure.message : failure}`)
  process.exitCode = 1
} else {
  for (const item of repaired) {
    lock.packages[item.key].resolved = item.resolved
    lock.packages[item.key].integrity = item.integrity
  }
  console.log(`[lockfile-integrity] verified ${repaired.length} package entries`)
  if (write) {
    writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8')
    console.log(`[lockfile-integrity] wrote ${lockPath}`)
  } else {
    console.log('[lockfile-integrity] dry run; pass --write to update the lockfile')
  }
}

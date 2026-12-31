#!/usr/bin/env node
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const seedPath = path.join(specialistsRoot, 'seed-catalog.json')
const manifestPath = path.join(specialistsRoot, 'manifest.json')
const check = process.argv.includes('--check')

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const readJson = (absolute) => JSON.parse(fs.readFileSync(absolute, 'utf8'))
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const safeId = /^[a-z0-9][a-z0-9-]{0,127}$/

const seedBytes = fs.readFileSync(seedPath)
const seed = JSON.parse(seedBytes.toString('utf8'))
assert(seed.version === 1, 'seed-catalog.json version must be 1')
assert(Array.isArray(seed.specialists), 'seed-catalog.json specialists must be an array')
assert(seed.specialists.length === 38, `Expected 38 Specialists, got ${seed.specialists.length}`)

const ids = new Set()
const specialists = seed.specialists.map((entry, index) => {
  const label = `specialists[${index}]`
  assert(typeof entry.id === 'string' && safeId.test(entry.id), `${label} id is invalid`)
  assert(!ids.has(entry.id), `Duplicate Specialist id: ${entry.id}`)
  ids.add(entry.id)

  const hasDirectory = typeof entry.directory === 'string' && entry.directory.length > 0
  const hasArchive = typeof entry.archive === 'string' && entry.archive.length > 0
  const hasRelease = typeof entry.release === 'string' && entry.release.length > 0
  assert(hasDirectory !== (hasArchive || hasRelease), `${entry.id} must have one package source`)

  if (hasDirectory) {
    const directory = path.join(specialistsRoot, entry.directory)
    const specialistPath = path.join(directory, 'specialist.json')
    const packageManifestPath = path.join(directory, 'manifest.json')
    assert(fs.existsSync(specialistPath), `${entry.id} specialist.json is missing`)
    assert(fs.existsSync(packageManifestPath), `${entry.id} manifest.json is missing`)
    const specialist = readJson(specialistPath)
    const packageManifest = readJson(packageManifestPath)
    assert(packageManifest.id === entry.id, `${entry.id} package manifest id does not match`)
    assert(semver.test(packageManifest.version), `${entry.id} version must be SemVer`)
    const displayName = entry.display_name ?? specialist.display_name ?? specialist.name
    const summary = entry.summary ?? specialist.description
    assert(
      typeof displayName === 'string' && displayName.trim(),
      `${entry.id} display_name is missing`
    )
    assert(typeof summary === 'string' && summary.trim(), `${entry.id} summary is missing`)
    return {
      id: entry.id,
      ...(entry.preinstall === true ? { preinstall: true } : {}),
      directory: entry.directory,
      display_name: displayName,
      summary,
      version: packageManifest.version,
      skill_count: Array.isArray(specialist.skill_ids) ? specialist.skill_ids.length : 0,
      connector_count: Array.isArray(specialist.connector_ids) ? specialist.connector_ids.length : 0
    }
  }

  assert(hasArchive && hasRelease, `${entry.id} must declare both archive and release`)
  const archivePath = path.join(specialistsRoot, entry.archive)
  const releasePath = path.join(specialistsRoot, entry.release)
  assert(fs.existsSync(archivePath), `${entry.id} archive is missing`)
  assert(fs.existsSync(releasePath), `${entry.id} release is missing`)
  const release = readJson(releasePath)
  assert(release.specialist_id === entry.id, `${entry.id} release specialist_id does not match`)
  assert(semver.test(release.version), `${entry.id} release version must be SemVer`)
  assert(
    release.artifact?.sha256 === sha256(fs.readFileSync(archivePath)),
    `${entry.id} release digest does not match its archive`
  )
  assert(
    typeof entry.display_name === 'string' && entry.display_name.trim(),
    `${entry.id} display_name is missing`
  )
  assert(
    typeof entry.summary === 'string' && entry.summary.trim(),
    `${entry.id} summary is missing`
  )
  return {
    id: entry.id,
    ...(entry.preinstall === true ? { preinstall: true } : {}),
    archive: entry.archive,
    release: entry.release,
    display_name: entry.display_name,
    summary: entry.summary,
    version: release.version,
    skill_count: release.defaults?.skill_ids?.length ?? 0,
    connector_count: release.defaults?.connector_ids?.length ?? 0,
    ...(release.source?.repository ? { repository: release.source.repository } : {}),
    ...(release.source?.commit ? { commit: release.source.commit } : {}),
    ...(release.source?.license ? { license: release.source.license } : {})
  }
})

const preinstalled = specialists.filter((entry) => entry.preinstall === true).length
const cloud = specialists.filter((entry) => entry.preinstall !== true).length
assert(preinstalled === 3, `Expected 3 preinstalled Specialists, got ${preinstalled}`)
assert(cloud === 35, `Expected 35 cloud Specialists, got ${cloud}`)

const manifest = {
  version: 1,
  generatedFrom: {
    path: 'seed-catalog.json',
    sha256: sha256(seedBytes)
  },
  source: seed.source,
  totals: {
    specialists: specialists.length,
    preinstalled,
    cloud
  },
  specialists
}
const serialized = `${JSON.stringify(manifest, null, 2)}\n`

if (check) {
  const current = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : ''
  if (current !== serialized) {
    console.error('Specialist manifest is stale. Run npm run generate:soma-specialist-manifest.')
    process.exit(1)
  }
  console.log(
    JSON.stringify(
      { ok: true, specialists: specialists.length, preinstalled, cloud, manifestPath },
      null,
      2
    )
  )
  process.exit(0)
}

fs.writeFileSync(manifestPath, serialized, 'utf8')
console.log(
  JSON.stringify({ specialists: specialists.length, preinstalled, cloud, manifestPath }, null, 2)
)

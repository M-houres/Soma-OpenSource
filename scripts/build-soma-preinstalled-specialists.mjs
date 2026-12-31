#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { unzipSync, zipSync } from 'fflate'

import {
  applySomaSpecialistPromptContract,
  SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER
} from './soma-specialist-prompt-contract.mjs'

const root = path.resolve(import.meta.dirname, '..')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const skillsRoot = path.join(root, 'resources', 'skills')
const seedPackagesRoot = path.join(specialistsRoot, 'seed-packages')
const catalogPath = path.join(specialistsRoot, 'seed-catalog.json')
const skillManifest = JSON.parse(fs.readFileSync(path.join(skillsRoot, 'manifest.json'), 'utf8'))
const skillManifestById = new Map(skillManifest.skills.map((skill) => [skill.id, skill]))
const TEST_FILE = /^skills\/[^/]+\/(?:tests?|__tests__)(?:\/|$)/i
const NOISE_FILE = /(?:^|\/)(?:\.DS_Store|Thumbs\.db)(?:\/|$)|^__MACOSX\//
const appVersion = String(
  JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
)
const commit = execSync('git rev-parse HEAD', { cwd: root, encoding: 'utf8' }).trim()
const check = process.argv.includes('--check')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const stringifyJson = (value) => `${JSON.stringify(value, null, 2)}\n`
const buildDeterministicSpecialistZip = (files) => {
  const zipOptions = { mtime: new Date(1980, 0, 1) }
  const entries = {}
  for (const [filePath, bytes] of Object.entries(files).sort(([left], [right]) =>
    left.localeCompare(right)
  )) {
    entries[filePath] = [bytes, zipOptions]
  }
  return zipSync(entries, { level: 6 })
}
const incrementPatch = (version) => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/u.exec(version)
  if (!match) throw new Error(`Invalid Specialist version: ${version}`)
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`
}
const filesUnder = (directory) => {
  const result = []
  const walk = (current) => {
    for (const entry of fs
      .readdirSync(current, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name))) {
      const absolute = path.join(current, entry.name)
      if (entry.isDirectory()) walk(absolute)
      else if (entry.isFile()) result.push(absolute)
    }
  }
  walk(directory)
  return result
}
const contentDigest = (files) => {
  const digest = createHash('sha256').update('OpenScience Skill content digest v1\0')
  const frame = (value) => {
    const bytes = Buffer.alloc(8)
    bytes.writeBigUInt64BE(BigInt(value))
    return bytes
  }
  for (const file of [...files].sort((left, right) =>
    left.relativePath.localeCompare(right.relativePath)
  )) {
    digest
      .update(frame(Buffer.byteLength(file.relativePath)))
      .update(Buffer.from(file.relativePath))
      .update(frame(file.content.length))
      .update(file.content)
  }
  return digest.digest('hex')
}

const catalog = readJson(catalogPath)
const preinstalled = catalog.specialists.filter((entry) => entry.preinstall === true)
if (preinstalled.length !== 3) {
  throw new Error(`Expected 3 preinstalled Specialists, got ${preinstalled.length}`)
}

const pending = []
const obsolete = new Set()
for (const entry of preinstalled) {
  const existingReleasePath = path.join(specialistsRoot, entry.release)
  const existingRelease = readJson(existingReleasePath)
  const existingArchive = unzipSync(
    new Uint8Array(fs.readFileSync(path.join(specialistsRoot, entry.archive)))
  )
  const existingPackageManifest = JSON.parse(
    Buffer.from(existingArchive['manifest.json']).toString('utf8')
  )
  const existingPackageSpecialist = JSON.parse(
    Buffer.from(existingArchive['specialist.json']).toString('utf8')
  )
  const requiresUpgrade = !String(existingPackageSpecialist.system_prompt ?? '').includes(
    SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER
  )
  const packageAppVersion = requiresUpgrade
    ? appVersion
    : String(existingPackageManifest.exported_with_app_version ?? appVersion)
  const nextVersion = requiresUpgrade
    ? incrementPatch(String(existingRelease.version))
    : String(existingRelease.version)
  const sourceDirectoryName =
    entry.directory ??
    (fs.existsSync(path.join(specialistsRoot, entry.id, 'specialist.json')) ? entry.id : undefined)
  const sourceDirectory = sourceDirectoryName
    ? path.join(specialistsRoot, sourceDirectoryName)
    : undefined
  let files
  if (sourceDirectory) {
    files = Object.fromEntries(
      filesUnder(sourceDirectory).map((absolute) => [
        path.relative(sourceDirectory, absolute).split(path.sep).join('/'),
        new Uint8Array(fs.readFileSync(absolute))
      ])
    )
  } else {
    files = unzipSync(new Uint8Array(fs.readFileSync(path.join(specialistsRoot, entry.archive))))
  }
  const specialist = JSON.parse(Buffer.from(files['specialist.json']).toString('utf8'))
  const specialistWithContract = {
    ...specialist,
    system_prompt: applySomaSpecialistPromptContract(String(specialist.system_prompt ?? ''))
  }
  files['manifest.json'] = new TextEncoder().encode(
    stringifyJson({
      schema_version: 1,
      id: entry.id,
      version: nextVersion,
      exported_with_app_version: packageAppVersion
    })
  )
  files['specialist.json'] = new TextEncoder().encode(stringifyJson(specialistWithContract))

  let skillMetadata = existingRelease.skills
  if (sourceDirectory) {
    for (const name of [...Object.keys(files)]) {
      if (name.startsWith('skills/')) delete files[name]
    }
    skillMetadata = []
    for (const skillId of specialist.skill_ids ?? []) {
      const skillDirectory = path.join(skillsRoot, skillId)
      const skillFiles = filesUnder(skillDirectory)
      const digestFiles = []
      let uncompressedBytes = 0
      for (const absolute of skillFiles) {
        const relativePath = path.relative(skillDirectory, absolute).split(path.sep).join('/')
        const archivePath = `skills/${skillId}/${relativePath}`
        if (TEST_FILE.test(archivePath) || NOISE_FILE.test(archivePath)) continue
        const content = new Uint8Array(fs.readFileSync(absolute))
        files[archivePath] = content
        digestFiles.push({ relativePath, content: Buffer.from(content) })
        uncompressedBytes += content.length
      }
      const metadata = skillManifestById.get(skillId)
      skillMetadata.push({
        id: skillId,
        name: skillId,
        display_name: (metadata?.name ?? skillId).slice(0, 160),
        description: (metadata?.description ?? skillId).slice(0, 500),
        path: `skills/${skillId}`,
        content_digest: contentDigest(digestFiles),
        file_count: digestFiles.length,
        uncompressed_bytes: uncompressedBytes
      })
    }
  }

  const archiveBytes = buildDeterministicSpecialistZip(files)
  const archiveName = `${entry.id}-${nextVersion}.zip`
  const releaseName = `${entry.id}-${nextVersion}.release.json`
  const archiveRelative = `seed-packages/${archiveName}`
  const releaseRelative = `seed-packages/${releaseName}`
  const release = {
    ...existingRelease,
    version: nextVersion,
    source: {
      ...existingRelease.source,
      commit: requiresUpgrade ? commit : existingRelease.source.commit
    },
    artifact: {
      ...existingRelease.artifact,
      path: `specialists/${entry.id}/${nextVersion}/${archiveName}`,
      github_release: {
        tag: `${entry.id}-v${nextVersion}`,
        asset_name: archiveName
      },
      sha256: sha256(archiveBytes),
      compressed_bytes: archiveBytes.length,
      uncompressed_bytes: Object.values(files).reduce((sum, value) => sum + value.length, 0),
      file_count: Object.keys(files).length
    },
    defaults: {
      skill_ids: [...new Set(specialist.skill_ids ?? [])],
      connector_ids: [...new Set(specialist.connector_ids ?? [])]
    },
    skills: skillMetadata,
    connectors: [...new Set(specialist.connector_ids ?? [])].map((id) => ({
      id,
      required: false,
      default_selected: true
    }))
  }

  pending.push({
    entry,
    nextVersion,
    archiveRelative,
    releaseRelative,
    archivePath: path.join(specialistsRoot, archiveRelative),
    releasePath: path.join(specialistsRoot, releaseRelative),
    archiveBytes,
    releaseText: stringifyJson(release),
    previousArchivePath: path.join(specialistsRoot, entry.archive),
    previousReleasePath: path.join(specialistsRoot, entry.release),
    sourceSpecialistPath: sourceDirectory
      ? path.join(sourceDirectory, 'specialist.json')
      : undefined,
    sourceSpecialistText: sourceDirectory ? stringifyJson(specialistWithContract) : undefined,
    sourceManifestPath: sourceDirectory ? path.join(sourceDirectory, 'manifest.json') : undefined,
    sourceManifestText: sourceDirectory
      ? stringifyJson({
          schema_version: 1,
          id: entry.id,
          version: nextVersion,
          exported_with_app_version: packageAppVersion
        })
      : undefined
  })
}

const nextCatalog = structuredClone(catalog)
for (const item of pending) {
  const entry = nextCatalog.specialists.find((candidate) => candidate.id === item.entry.id)
  if (item.previousArchivePath !== item.archivePath) obsolete.add(item.previousArchivePath)
  if (item.previousReleasePath !== item.releasePath) obsolete.add(item.previousReleasePath)
  entry.archive = item.archiveRelative
  entry.release = item.releaseRelative
}

const changed = pending.some(
  (item) =>
    !fs.existsSync(item.archivePath) ||
    !fs.existsSync(item.releasePath) ||
    !fs.readFileSync(item.archivePath).equals(Buffer.from(item.archiveBytes)) ||
    fs.readFileSync(item.releasePath, 'utf8') !== item.releaseText ||
    (item.sourceSpecialistPath !== undefined &&
      fs.readFileSync(item.sourceSpecialistPath, 'utf8') !== item.sourceSpecialistText) ||
    (item.sourceManifestPath !== undefined &&
      fs.readFileSync(item.sourceManifestPath, 'utf8') !== item.sourceManifestText)
)
if (check) {
  if (changed || fs.readFileSync(catalogPath, 'utf8') !== stringifyJson(nextCatalog)) {
    throw new Error(
      'Preinstalled Specialist packages are stale. Run npm run generate:soma-preinstalled-specialists.'
    )
  }
} else {
  for (const item of pending) {
    fs.mkdirSync(path.dirname(item.archivePath), { recursive: true })
    fs.writeFileSync(item.archivePath, item.archiveBytes)
    fs.writeFileSync(item.releasePath, item.releaseText)
    if (item.sourceSpecialistPath && item.sourceSpecialistText) {
      fs.writeFileSync(item.sourceSpecialistPath, item.sourceSpecialistText)
    }
    if (item.sourceManifestPath && item.sourceManifestText) {
      fs.writeFileSync(item.sourceManifestPath, item.sourceManifestText)
    }
  }
  fs.writeFileSync(catalogPath, stringifyJson(nextCatalog))
  const seedRoot = path.resolve(seedPackagesRoot)
  for (const obsoletePath of obsolete) {
    const resolved = path.resolve(obsoletePath)
    if (path.dirname(resolved) !== seedRoot) {
      throw new Error(`Refusing to remove path outside seed-packages: ${resolved}`)
    }
    if (fs.existsSync(resolved)) fs.rmSync(resolved)
  }
}

console.log(
  JSON.stringify(
    {
      ok: true,
      mode: check ? 'check' : 'write',
      appVersion,
      specialists: pending.map((item) => ({
        id: item.entry.id,
        archive: item.archiveRelative,
        release: item.releaseRelative,
        version: item.nextVersion
      }))
    },
    null,
    2
  )
)

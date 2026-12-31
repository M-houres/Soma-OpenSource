#!/usr/bin/env node
/* Remove test-only files from bundled Specialist archives and refresh their release manifests. */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { unzipSync, zipSync } from 'fflate'

const root = path.resolve(import.meta.dirname, '..')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const catalogPath = path.join(specialistsRoot, 'seed-catalog.json')
const MTIME = new Date('2026-01-01T00:00:00.000Z')
const TEST_DIRECTORY = /^skills\/[^/]+\/(?:tests?|__tests__)(?:\/|$)/i
const NOISE = /(?:^|\/)(?:\.DS_Store|Thumbs\.db)(?:\/|$)|^__MACOSX\//

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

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

export const pruneSeedArchive = (archiveBytes, release) => {
  const unpacked = unzipSync(archiveBytes)
  const files = {}
  const removed = []
  for (const name of Object.keys(unpacked).sort()) {
    if (TEST_DIRECTORY.test(name) || NOISE.test(name)) {
      removed.push(name)
      continue
    }
    files[name] = unpacked[name]
  }
  if (removed.length === 0) return { archiveBytes, release, removed }

  const rebuilt = zipSync(files, { level: 9, mtime: MTIME })
  const nextRelease = structuredClone(release)
  nextRelease.artifact = {
    ...nextRelease.artifact,
    sha256: sha256(rebuilt),
    compressed_bytes: rebuilt.length,
    uncompressed_bytes: Object.values(files).reduce((sum, value) => sum + value.length, 0),
    file_count: Object.keys(files).length
  }
  nextRelease.skills = (nextRelease.skills ?? []).map((skill) => {
    const prefix = `skills/${skill.id}/`
    const skillFiles = Object.entries(files)
      .filter(([name]) => name.startsWith(prefix))
      .map(([name, content]) => ({
        relativePath: name.slice(prefix.length),
        content: Buffer.from(content)
      }))
    if (skillFiles.length === 0) throw new Error(`${skill.id}: filtered archive has no Skill files.`)
    return {
      ...skill,
      content_digest: contentDigest(skillFiles),
      file_count: skillFiles.length,
      uncompressed_bytes: skillFiles.reduce((sum, file) => sum + file.content.length, 0)
    }
  })
  return { archiveBytes: rebuilt, release: nextRelease, removed }
}

const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'))
let removedTotal = 0
for (const entry of catalog.specialists ?? []) {
  if (typeof entry.archive !== 'string' || typeof entry.release !== 'string') continue
  const archivePath = path.join(specialistsRoot, entry.archive)
  const releasePath = path.join(specialistsRoot, entry.release)
  const before = readFileSync(archivePath)
  const release = JSON.parse(readFileSync(releasePath, 'utf8'))
  const result = pruneSeedArchive(new Uint8Array(before), release)
  if (result.removed.length === 0) {
    console.log(`${entry.id}: already clean (${before.length} bytes)`)
    continue
  }
  writeFileSync(archivePath, Buffer.from(result.archiveBytes))
  writeFileSync(releasePath, `${JSON.stringify(result.release, null, 2)}\n`)
  removedTotal += result.removed.length
  console.log(
    `${entry.id}: removed ${result.removed.length} test files, ${before.length} -> ${result.archiveBytes.length} bytes`
  )
}
console.log(`Removed ${removedTotal} test files from bundled Specialist archives.`)

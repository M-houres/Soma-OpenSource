/* eslint-disable @typescript-eslint/explicit-function-return-type */

import { existsSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { artifactHash } from './release-artifact-validation.mjs'

// These files are derived from SHA256SUMS.txt (the ledger records its digest, and the manifest
// records the ledger). Including them here would create a circular checksum and make the published
// manifest stale as soon as the checksum file was rewritten.
const GENERATED_RELEASE_FILES = new Set([
  'SHA256SUMS.txt',
  'release-ledger.json',
  'release-manifest.json',
  'release-manifest.json.sha256'
])

const assertSimpleFileName = (name) => {
  if (
    typeof name !== 'string' ||
    name.length === 0 ||
    name !== name.split(/[\\/]/u).pop() ||
    name === '.' ||
    name === '..'
  ) {
    throw new Error(`Invalid release checksum file name: ${String(name)}`)
  }
}

// Write the detached checksum manifest after every release input exists, but before the ledger and
// release manifest are generated. The caller must not add generated release metadata to this list.
export function writeReleaseChecksumManifest({ directory, requiredFiles, optionalFiles = [] }) {
  if (!Array.isArray(requiredFiles) || requiredFiles.length === 0) {
    throw new Error('Release checksum manifest requires at least one file')
  }
  const names = new Set()
  for (const name of requiredFiles) {
    assertSimpleFileName(name)
    if (GENERATED_RELEASE_FILES.has(name)) {
      throw new Error(`Cannot include generated release metadata in SHA256SUMS.txt: ${name}`)
    }
    const path = join(directory, name)
    if (!existsSync(path) || !statSync(path).isFile()) {
      throw new Error(`Missing release checksum input: ${path}`)
    }
    names.add(name)
  }
  for (const name of optionalFiles) {
    assertSimpleFileName(name)
    if (GENERATED_RELEASE_FILES.has(name)) {
      throw new Error(`Cannot include generated release metadata in SHA256SUMS.txt: ${name}`)
    }
    const path = join(directory, name)
    if (existsSync(path) && statSync(path).isFile()) names.add(name)
  }
  const lines = [...names]
    .sort((left, right) => left.localeCompare(right, 'en'))
    .map((name) => `${artifactHash(join(directory, name), 'sha256')}  ${name}`)
  writeFileSync(join(directory, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`, 'utf8')
  return [...names]
}

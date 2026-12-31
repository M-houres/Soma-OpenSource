/* eslint-disable @typescript-eslint/explicit-function-return-type */

import { createHash } from 'node:crypto'
import { open, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { getRawHeader } from '@electron/asar'

const DATA_START = 8
const SHA256_PATTERN = /^[0-9a-f]{64}$/u
const DEFAULT_FORBIDDEN_PREFIXES = Object.freeze([
  '$d',
  '.artifacts',
  '.claude',
  '.codex',
  '.dev-isolate',
  '.hallmark',
  '.open-science-test-runtime',
  '.scratch',
  '.superpowers',
  '.worktree',
  'blob-report',
  'coverage',
  'docs/internal',
  'docs/superpowers',
  'local',
  'playwright-report',
  'artifacts',
  'release',
  'resources/cases',
  'resources/cloud-skills',
  'resources/marketplace',
  'resources/skill-packages',
  'services',
  'test-results',
  'tmp',
  'website'
])
const DEFAULT_FORBIDDEN_SUFFIXES = Object.freeze(['.log'])
const REQUIRED_ENTRIES = Object.freeze([
  'out/main/index.js',
  'out/preload/index.js',
  'out/renderer/index.html',
  'out/web/index.html'
])

const normalizeEntryPath = (entryPath) => entryPath.replaceAll('\\', '/')

const isWithinPrefix = (entryPath, prefix) => {
  const normalized = normalizeEntryPath(prefix).replace(/\/+$/u, '')
  return entryPath === normalized || entryPath.startsWith(`${normalized}/`)
}

const collectArchiveEntries = (header) => {
  const packed = []
  const unpacked = []
  const links = []
  const allPaths = []

  const visit = (node, entryPath) => {
    if (node?.files) {
      for (const [name, child] of Object.entries(node.files)) {
        visit(child, entryPath ? `${entryPath}/${name}` : name)
      }
      return
    }
    if (entryPath) allPaths.push(entryPath)
    if (node?.link) {
      links.push(entryPath)
      return
    }
    if (node?.unpacked) {
      unpacked.push(entryPath)
      return
    }
    packed.push({ entryPath, ...node })
  }

  visit(header, '')
  return { packed, unpacked, links, allPaths }
}

const readExactly = async (handle, buffer, position) => {
  let offset = 0
  while (offset < buffer.length) {
    const { bytesRead } = await handle.read(
      buffer,
      offset,
      buffer.length - offset,
      position + offset
    )
    if (bytesRead === 0) throw new Error('Unexpected end of ASAR archive while reading an entry.')
    offset += bytesRead
  }
}

const hashBlocks = (content, blockSize) => {
  if (content.length === 0) return [createHash('sha256').update(content).digest('hex')]
  const hashes = []
  for (let offset = 0; offset < content.length; offset += blockSize) {
    hashes.push(
      createHash('sha256')
        .update(content.subarray(offset, offset + blockSize))
        .digest('hex')
    )
  }
  return hashes
}

const parsePackageJson = (content, archivePath) => {
  let packageJson
  try {
    packageJson = JSON.parse(content.toString('utf8'))
  } catch (cause) {
    throw new Error(`Packaged package.json is not valid UTF-8 JSON: ${archivePath}`, { cause })
  }
  if (typeof packageJson !== 'object' || packageJson === null || Array.isArray(packageJson)) {
    throw new Error(`Packaged package.json must contain a JSON object: ${archivePath}`)
  }
  return packageJson
}

const validatePackageIdentity = (packageJson, options) => {
  if (options.expectedNames?.length && !options.expectedNames.includes(packageJson.name)) {
    throw new Error(
      `Packaged application name ${JSON.stringify(packageJson.name)} is not one of ${options.expectedNames.join(', ')}.`
    )
  }
  if (options.expectedVersion && packageJson.version !== options.expectedVersion) {
    throw new Error(
      `Packaged application version ${JSON.stringify(packageJson.version)} does not match ${options.expectedVersion}.`
    )
  }
  if (typeof packageJson.version !== 'string' || !packageJson.version.trim()) {
    throw new Error('Packaged package.json is missing a non-empty version.')
  }
  if (packageJson.main !== options.expectedMain) {
    throw new Error(
      `Packaged application main ${JSON.stringify(packageJson.main)} does not match ${options.expectedMain}.`
    )
  }
}

const verifyPackagedAsar = async (
  archivePath,
  {
    expectedNames = ['soma', 'open-science'],
    expectedVersion,
    expectedMain = './out/main/index.js',
    forbiddenPrefixes = DEFAULT_FORBIDDEN_PREFIXES,
    forbiddenSuffixes = DEFAULT_FORBIDDEN_SUFFIXES
  } = {}
) => {
  const resolvedArchive = resolve(archivePath)
  const archiveStat = await stat(resolvedArchive)
  if (!archiveStat.isFile() || archiveStat.size < DATA_START) {
    throw new Error(`Packaged ASAR is missing or truncated: ${resolvedArchive}`)
  }

  let rawHeader
  try {
    rawHeader = getRawHeader(resolvedArchive)
  } catch (cause) {
    throw new Error(`Packaged ASAR header is unreadable: ${resolvedArchive}`, { cause })
  }
  const { packed, unpacked, links, allPaths } = collectArchiveEntries(rawHeader.header)
  for (const entryPath of allPaths) {
    const forbidden = forbiddenPrefixes.find((prefix) => isWithinPrefix(entryPath, prefix))
    if (forbidden) {
      throw new Error(`Packaged ASAR contains forbidden local evidence path: ${entryPath}`)
    }
    const normalizedEntryPath = normalizeEntryPath(entryPath).toLowerCase()
    if (forbiddenSuffixes.some((suffix) => normalizedEntryPath.endsWith(suffix))) {
      throw new Error(`Packaged ASAR contains forbidden local evidence file: ${entryPath}`)
    }
  }

  const dataStart = DATA_START + rawHeader.headerSize
  let packedBytes = 0
  let packageJson
  const handle = await open(resolvedArchive, 'r')
  try {
    for (const entry of [...packed].sort(
      (left, right) => Number(left.offset) - Number(right.offset)
    )) {
      const size = Number(entry.size)
      const offset = Number(entry.offset)
      const integrity = entry.integrity
      if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(offset) || offset < 0) {
        throw new Error(`Packaged ASAR entry has invalid size or offset: ${entry.entryPath}`)
      }
      if (dataStart + offset + size > archiveStat.size) {
        throw new Error(`Packaged ASAR entry extends beyond the archive: ${entry.entryPath}`)
      }
      if (
        !integrity ||
        integrity.algorithm !== 'SHA256' ||
        !SHA256_PATTERN.test(integrity.hash) ||
        !Number.isSafeInteger(integrity.blockSize) ||
        integrity.blockSize <= 0 ||
        !Array.isArray(integrity.blocks) ||
        integrity.blocks.some((block) => !SHA256_PATTERN.test(block))
      ) {
        throw new Error(
          `Packaged ASAR entry has invalid SHA-256 integrity metadata: ${entry.entryPath}`
        )
      }

      const content = Buffer.allocUnsafe(size)
      await readExactly(handle, content, dataStart + offset)
      const actualHash = createHash('sha256').update(content).digest('hex')
      if (actualHash !== integrity.hash) {
        throw new Error(
          `Packaged ASAR entry SHA-256 mismatch: ${entry.entryPath} (expected ${integrity.hash}, got ${actualHash}).`
        )
      }
      const actualBlocks = hashBlocks(content, integrity.blockSize)
      if (
        actualBlocks.length !== integrity.blocks.length ||
        actualBlocks.some((block, index) => block !== integrity.blocks[index])
      ) {
        throw new Error(`Packaged ASAR entry block integrity mismatch: ${entry.entryPath}`)
      }
      if (entry.entryPath === 'package.json')
        packageJson = parsePackageJson(content, resolvedArchive)
      packedBytes += size
    }
  } finally {
    await handle.close()
  }

  for (const requiredEntry of REQUIRED_ENTRIES) {
    if (!allPaths.includes(requiredEntry)) {
      throw new Error(`Packaged ASAR is missing required runtime entry: ${requiredEntry}`)
    }
  }

  if (!packageJson) throw new Error(`Packaged ASAR is missing package.json: ${resolvedArchive}`)
  validatePackageIdentity(packageJson, { expectedNames, expectedVersion, expectedMain })

  return {
    archive: resolvedArchive,
    archiveBytes: archiveStat.size,
    headerBytes: rawHeader.headerSize,
    packedEntries: packed.length,
    unpackedEntries: unpacked.length,
    linkedEntries: links.length,
    packedBytes,
    package: {
      name: packageJson.name,
      version: packageJson.version,
      main: packageJson.main
    }
  }
}

const parseArguments = (argv) => {
  const valueFor = (name) => {
    const index = argv.indexOf(name)
    return index === -1 ? undefined : argv[index + 1]
  }
  const archive = argv[0]
  if (!archive || archive.startsWith('--')) {
    throw new Error(
      'Usage: node scripts/verify-packaged-asar.mjs <app.asar> [--expected-version <version>] [--expected-name <name[,name]>] [--expected-main <path>]'
    )
  }
  const expectedName = valueFor('--expected-name')
  return {
    archive,
    expectedVersion: valueFor('--expected-version'),
    expectedNames: expectedName ? expectedName.split(',').map((name) => name.trim()) : undefined,
    expectedMain: valueFor('--expected-main') ?? './out/main/index.js'
  }
}

const invokedAsScript =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (invokedAsScript) {
  try {
    const options = parseArguments(process.argv.slice(2))
    const result = await verifyPackagedAsar(options.archive, {
      expectedVersion: options.expectedVersion,
      expectedNames: options.expectedNames,
      expectedMain: options.expectedMain
    })
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}

export {
  DEFAULT_FORBIDDEN_PREFIXES,
  DEFAULT_FORBIDDEN_SUFFIXES,
  parseArguments,
  verifyPackagedAsar
}

import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'

import { zipSync } from 'fflate'
import yaml from 'js-yaml'

export const SOMA_CASE_PACKAGE_ARCHIVE_LIMITS = Object.freeze({
  maxArchiveBytes: 128 * 1024 * 1024,
  maxBundledSnapshotBytes: 8 * 1024 * 1024,
  maxBundledSnapshotTotalBytes: 24 * 1024 * 1024,
  maxFileBytes: 32 * 1024 * 1024,
  maxEntries: 4_096
})

const CASE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u
const FIXED_MTIME = new Date(1980, 0, 1, 0, 0, 0, 0)
const DATA_CONTRACT_FILES = new Set([
  'data/manifest.yaml',
  'data/fetch.py',
  'data/fetch.ps1',
  'data/fetch.sh',
  'data/fetch.mjs',
  'data/fetch.js',
  'data/data.md',
  'data/readme.md',
  'data/schema.json',
  'data/snapshot-integrity.mjs',
  'data/source-lock.json',
  'data/dictionary.json',
  'data/checksums.sha256'
])
const RAW_DATA_ROOTS = ['raw', 'raw-data', 'datasets', 'data/raw', 'data/raw-data', 'data/datasets']
const IGNORED_DIRECTORY_NAMES = new Set([
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'node_modules',
  'venv'
])
const IGNORED_DIRECTORIES = new Set(['data/cache'])
const IGNORED_FILES = new Set(['.ds_store', '.verification-variables.json', 'thumbs.db'])
const IGNORED_FILE_PATTERN = /\.(?:pyc|pyo)$/iu
const BUNDLED_SNAPSHOT_PATTERN = /^data\/snapshots\/.+\.(?:csv|json|pdb|tsv|xml)$/iu
const MAX_PRIVATE_CONTENT_SCAN_BYTES = 1024 * 1024
const REQUIRED_PACKAGE_DIRECTORIES = [
  'research',
  'workflow',
  'data',
  'results',
  'evidence',
  'exports'
]
const REQUIRED_PACKAGE_README = /^readme(?:\.md|\.txt)?$/iu
const PRIVATE_CONTENT_EXTENSIONS = new Set([
  '.csv',
  '.json',
  '.md',
  '.mjs',
  '.js',
  '.pdb',
  '.ps1',
  '.py',
  '.sh',
  '.tsv',
  '.txt',
  '.xml',
  '.yaml',
  '.yml'
])
const FORBIDDEN_PRIVATE_PATH_PATTERNS = [
  /(?:^|[\s"'`])(?:[A-Za-z]:\\Users\\[^\\\s"'`]+)/iu,
  /(?:^|[\s"'`])\/Users\/[^/\s"'`]+/u,
  /(?:^|[\s"'`])\/home\/[^/\s"'`]+/u
]
const FORBIDDEN_SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/u,
  /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/u,
  /\bsk-[A-Za-z0-9_-]{32,}\b/u
]

const toArchivePath = (relativePath) => relativePath.split(sep).join('/')

const isRawDataPath = (path) =>
  RAW_DATA_ROOTS.some((root) => path === root || path.startsWith(`${root}/`))

const isForbiddenPackagePath = (path) => {
  const segments = path.toLowerCase().split('/')
  const name = segments.at(-1) ?? ''
  if (segments.some((segment) => segment === '.soma-case' || segment === '.ssh')) return true
  if (segments[0] === '.git' || segments[0] === '.claude' || segments[0] === '.codex') return true
  if (segments[0] === 'sessions' || segments[0] === 'transcripts') return true
  if (name === '.env' || name.startsWith('.env.')) return true
  if (
    name === '.npmrc' ||
    name === '.pypirc' ||
    name === '.netrc' ||
    name === 'id_rsa' ||
    name === 'id_ed25519' ||
    name === 'credentials' ||
    name === 'credentials.json'
  ) {
    return true
  }
  return /\.(?:pem|key|p12|pfx)$/iu.test(name)
}

const assertForbiddenPackagePath = (path) => {
  if (isForbiddenPackagePath(path)) {
    throw new Error(
      `Case packages must not contain credentials, private keys, or runtime state: ${path}`
    )
  }
}

const assertSafePackageText = (path, content) => {
  if (!PRIVATE_CONTENT_EXTENSIONS.has(extname(path).toLowerCase())) return
  if (content.length > MAX_PRIVATE_CONTENT_SCAN_BYTES) return
  const text = content.toString('utf8')
  if (
    FORBIDDEN_PRIVATE_PATH_PATTERNS.some((pattern) => pattern.test(text)) ||
    FORBIDDEN_SECRET_PATTERNS.some((pattern) => pattern.test(text))
  ) {
    throw new Error(`Case packages must not contain private local paths or credentials: ${path}`)
  }
}

const assertRequiredPackageLayout = async (caseRoot) => {
  for (const directory of REQUIRED_PACKAGE_DIRECTORIES) {
    const details = await lstat(join(caseRoot, directory)).catch(() => undefined)
    if (!details?.isDirectory() || details.isSymbolicLink()) {
      throw new Error(`A case package must contain ${directory}/ as a plain directory.`)
    }
  }
  const names = await readdir(caseRoot)
  const readme = names.find((name) => REQUIRED_PACKAGE_README.test(name))
  if (!readme) throw new Error('A case package must contain README.md at its root.')
  const details = await lstat(join(caseRoot, readme))
  if (!details.isFile() || details.isSymbolicLink()) {
    throw new Error('The root README must be a regular file.')
  }
}

const assertAllowedDataPath = (path) => {
  if (isRawDataPath(path)) {
    throw new Error(`Raw datasets must not be bundled in a case package: ${path}`)
  }
  if (path.startsWith('data/snapshots/')) {
    if (!BUNDLED_SNAPSHOT_PATTERN.test(path)) {
      throw new Error(`Bundled snapshots must be CSV, JSON, PDB, TSV, or XML files: ${path}`)
    }
    return
  }
  if (path === 'data' || path.startsWith('data/')) {
    if (!DATA_CONTRACT_FILES.has(path.toLowerCase())) {
      throw new Error(`Only documented data contract files are allowed under data/: ${path}`)
    }
  }
}

const readCaseIdentity = async (caseRoot) => {
  let value
  try {
    value = yaml.load(await readFile(join(caseRoot, 'case.yaml'), 'utf8'))
  } catch (error) {
    throw new Error(
      `A case package must contain a readable case.yaml: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('case.yaml must contain a mapping.')
  }
  if (value.schemaVersion !== 1) throw new Error('case.yaml schemaVersion must be 1.')
  if (typeof value.id !== 'string' || !CASE_ID_PATTERN.test(value.id)) {
    throw new Error('case.yaml id must be a lowercase hyphenated case identifier.')
  }
  if (typeof value.version !== 'string' || !VERSION_PATTERN.test(value.version)) {
    throw new Error('case.yaml version must be a semantic version such as 1.0.0.')
  }
  return { caseId: value.id, version: value.version }
}

const assertBundledSnapshotDeclarations = async (caseRoot, files) => {
  const snapshots = files.filter((file) => file.path.startsWith('data/snapshots/'))
  if (snapshots.length === 0) return

  let manifest
  try {
    manifest = yaml.load(await readFile(join(caseRoot, 'data', 'manifest.yaml'), 'utf8'))
  } catch (error) {
    throw new Error(
      `Bundled snapshots require a readable data/manifest.yaml: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  const declared = new Map()
  for (const dataset of Array.isArray(manifest?.datasets) ? manifest.datasets : []) {
    for (const file of Array.isArray(dataset?.files) ? dataset.files : []) {
      if (typeof file?.bundledPath !== 'string') continue
      if (declared.has(file.bundledPath)) {
        throw new Error(`A bundled snapshot is declared more than once: ${file.bundledPath}`)
      }
      declared.set(file.bundledPath, file)
    }
  }

  const actualPaths = new Set(snapshots.map((file) => file.path))
  for (const snapshot of snapshots) {
    const declaration = declared.get(snapshot.path)
    if (!declaration) {
      throw new Error(`A bundled snapshot is not declared in data/manifest.yaml: ${snapshot.path}`)
    }
    if (declaration.sizeBytes !== snapshot.bytes) {
      throw new Error(`A bundled snapshot size does not match its declaration: ${snapshot.path}`)
    }
    const digest = createHash('sha256')
      .update(await readFile(snapshot.absolutePath))
      .digest('hex')
    if (digest !== declaration.sha256) {
      throw new Error(`A bundled snapshot SHA-256 does not match its declaration: ${snapshot.path}`)
    }
  }
  for (const declaredPath of declared.keys()) {
    if (!actualPaths.has(declaredPath)) {
      throw new Error(`A declared bundled snapshot is missing from the package: ${declaredPath}`)
    }
  }
}

const collectCaseFiles = async (caseRoot, limits) => {
  const files = []
  let totalBytes = 0
  let bundledSnapshotBytes = 0

  const visit = async (directory) => {
    const entries = await readdir(directory, { withFileTypes: true })
    entries.sort((left, right) => left.name.localeCompare(right.name, 'en'))
    for (const entry of entries) {
      const absolutePath = join(directory, entry.name)
      const archivePath = toArchivePath(relative(caseRoot, absolutePath))
      if (entry.isSymbolicLink()) {
        throw new Error(`Symbolic links are not allowed in a case package: ${archivePath}`)
      }
      if (entry.isDirectory()) {
        if (
          IGNORED_DIRECTORY_NAMES.has(entry.name.toLowerCase()) ||
          IGNORED_DIRECTORIES.has(archivePath)
        ) {
          continue
        }
        assertForbiddenPackagePath(archivePath)
        if (isRawDataPath(archivePath)) assertAllowedDataPath(archivePath)
        await visit(absolutePath)
        continue
      }
      if (!entry.isFile()) {
        throw new Error(`Only regular files and directories are allowed: ${archivePath}`)
      }
      if (IGNORED_FILES.has(entry.name.toLowerCase())) continue
      if (IGNORED_FILE_PATTERN.test(entry.name)) continue
      if (IGNORED_DIRECTORIES.has(archivePath)) continue
      assertForbiddenPackagePath(archivePath)
      assertAllowedDataPath(archivePath)

      const details = await lstat(absolutePath)
      if (!details.isFile() || details.isSymbolicLink()) {
        throw new Error(`Case package entry must be a regular file: ${archivePath}`)
      }
      if (details.size > limits.maxFileBytes) {
        throw new Error(
          `Case package file exceeds the ${limits.maxFileBytes}-byte limit: ${archivePath}`
        )
      }
      if (details.size <= MAX_PRIVATE_CONTENT_SCAN_BYTES) {
        assertSafePackageText(archivePath, await readFile(absolutePath))
      }
      if (archivePath.startsWith('data/snapshots/')) {
        if (details.size > limits.maxBundledSnapshotBytes) {
          throw new Error(
            `Bundled snapshot exceeds the ${limits.maxBundledSnapshotBytes}-byte limit: ${archivePath}`
          )
        }
        bundledSnapshotBytes += details.size
        if (bundledSnapshotBytes > limits.maxBundledSnapshotTotalBytes) {
          throw new Error(
            `Bundled snapshots exceed the ${limits.maxBundledSnapshotTotalBytes}-byte total limit.`
          )
        }
      }
      totalBytes += details.size
      if (totalBytes > limits.maxArchiveBytes) {
        throw new Error(`Case package exceeds the ${limits.maxArchiveBytes}-byte extracted limit.`)
      }
      files.push({ path: archivePath, absolutePath, bytes: details.size })
      if (files.length > limits.maxEntries) {
        throw new Error(`Case package exceeds the ${limits.maxEntries} entry limit.`)
      }
    }
  }

  await visit(caseRoot)
  files.sort((left, right) => left.path.localeCompare(right.path, 'en'))
  return { files, totalBytes }
}

export const packSomaCaseDirectory = async (options) => {
  const caseRoot = resolve(options?.caseRoot ?? '')
  const limits = { ...SOMA_CASE_PACKAGE_ARCHIVE_LIMITS, ...(options?.limits ?? {}) }
  const rootDetails = await lstat(caseRoot).catch(() => undefined)
  if (!rootDetails?.isDirectory() || rootDetails.isSymbolicLink()) {
    throw new Error('--case must point to a regular case package directory.')
  }

  const identity = await readCaseIdentity(caseRoot)
  await assertRequiredPackageLayout(caseRoot)
  const { files, totalBytes } = await collectCaseFiles(caseRoot, limits)
  await assertBundledSnapshotDeclarations(caseRoot, files)
  if (!files.some((file) => file.path === 'case.yaml')) {
    throw new Error('The case package is missing case.yaml at its root.')
  }

  const zippable = Object.create(null)
  for (const file of files) {
    zippable[file.path] = new Uint8Array(await readFile(file.absolutePath))
  }
  const zipBytes = Buffer.from(
    zipSync(zippable, {
      level: 9,
      mtime: FIXED_MTIME,
      os: 3,
      attrs: 0o100644 << 16
    })
  )
  if (zipBytes.length === 0 || zipBytes.length > limits.maxArchiveBytes) {
    throw new Error(`Compressed case package exceeds the ${limits.maxArchiveBytes}-byte limit.`)
  }

  return {
    ...identity,
    zipBytes,
    sha256: createHash('sha256').update(zipBytes).digest('hex'),
    bytes: zipBytes.length,
    uncompressedBytes: totalBytes,
    entries: files.map((file) => file.path)
  }
}

export const writeSomaCasePackage = async (options) => {
  const outputPath = resolve(options?.outputPath ?? '')
  const packed = await packSomaCaseDirectory(options)
  await mkdir(dirname(outputPath), { recursive: true })
  const temporaryPath = `${outputPath}.${process.pid}.${randomUUID()}.tmp`
  try {
    await writeFile(temporaryPath, packed.zipBytes, { mode: 0o600 })
    await rm(outputPath, { force: true })
    await rename(temporaryPath, outputPath)
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => undefined)
    throw error
  }
  const persisted = await readFile(outputPath)
  const persistedSha256 = createHash('sha256').update(persisted).digest('hex')
  if (persisted.length !== packed.bytes || persistedSha256 !== packed.sha256) {
    throw new Error('The written case package does not match the generated archive.')
  }
  return { ...packed, outputPath }
}

import { createHash } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { crc32, inflateRawSync } from 'node:zlib'

import {
  formatSomaCasePackageIssues,
  parseSomaCaseDataManifest,
  parseSomaCasePackage,
  SOMA_CASE_MAX_SOURCE_BYTES,
  type SomaCaseDataManifest,
  type SomaCaseDataManifestDataset,
  type SomaCasePackage
} from '../../shared/soma-case-package'

export const DEFAULT_SOMA_CASE_ARCHIVE_LIMITS = Object.freeze({
  maxArchiveBytes: 128 * 1024 * 1024,
  maxFileBytes: 32 * 1024 * 1024,
  maxEntries: 4_096
})

export const SOMA_CASE_IMPORT_STAGING_PREFIX = 'soma-case-import-'
export const SOMA_CASE_IMPORT_OWNER_SUFFIX = '.owner.json'
export const SOMA_CASE_IMPORT_STALE_MS = 6 * 60 * 60 * 1_000

type SomaCaseImportOwner = Readonly<{
  schemaVersion: 1
  pid: number
  startedAt: string
}>

export type SomaCaseImportStagingSweepOptions = Readonly<{
  now?: () => number
  isProcessAlive?: (pid: number) => boolean
}>

const SOMA_CASE_SAMPLE_MAX_BYTES = 1024 * 1024
const SOMA_CASE_SNAPSHOT_MAX_BYTES = 8 * 1024 * 1024
const SOMA_CASE_SNAPSHOT_TOTAL_MAX_BYTES = 24 * 1024 * 1024
const BUNDLED_SNAPSHOT_PATTERN = /\.(?:csv|json|pdb|tsv|xml)$/iu
const MAX_RELATIVE_PATH_LENGTH = 512
const MAX_PRIVATE_CONTENT_SCAN_BYTES = 1024 * 1024
const REQUIRED_PACKAGE_DIRECTORIES = [
  'research',
  'workflow',
  'data',
  'results',
  'evidence',
  'exports'
] as const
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
] as const
const FORBIDDEN_SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/u,
  /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/u,
  /\bsk-[A-Za-z0-9_-]{32,}\b/u
] as const
const ZIP_EOCD_SIGNATURE = 0x06054b50
const ZIP_CENTRAL_SIGNATURE = 0x02014b50
const ZIP_LOCAL_SIGNATURE = 0x04034b50
const ZIP_UTF8_FLAG = 0x0800
const ZIP_ENCRYPTED_FLAG = 0x0001
const ZIP_DIRECTORY_ATTRIBUTE = 0x10
const ZIP64_SENTINEL_16 = 0xffff
const ZIP64_SENTINEL_32 = 0xffffffff
const ZIP_NAME_DECODER = new TextDecoder('utf-8', { fatal: true })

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

const GENERATED_DIRECTORY_NAMES = new Set([
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'node_modules',
  'venv'
])
const GENERATED_FILE_NAMES = new Set(['.ds_store', '.verification-variables.json', 'thumbs.db'])
const GENERATED_FILE_PATTERN = /\.(?:pyc|pyo)$/iu

const isGeneratedPackagePath = (path: string, name: string): boolean => {
  const lowerName = name.toLowerCase()
  return (
    path === 'data/cache' ||
    path.startsWith('data/cache/') ||
    GENERATED_DIRECTORY_NAMES.has(lowerName) ||
    GENERATED_FILE_NAMES.has(lowerName) ||
    GENERATED_FILE_PATTERN.test(name)
  )
}

const isForbiddenPackagePath = (path: string): boolean => {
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

export type SomaCaseArchiveIssueCode =
  | 'invalid-source'
  | 'unsupported-source'
  | 'source-symlink'
  | 'archive-too-large'
  | 'file-too-large'
  | 'too-many-entries'
  | 'unsafe-path'
  | 'duplicate-entry'
  | 'symlink-entry'
  | 'unsupported-entry'
  | 'missing-case-yaml'
  | 'invalid-case-package'
  | 'invalid-data-manifest'
  | 'forbidden-package-content'
  | 'missing-required-entry'
  | 'raw-data-bundled'
  | 'invalid-limits'
  | 'io-error'

export type SomaCaseArchiveIssue = Readonly<{
  code: SomaCaseArchiveIssueCode
  path: string
  message: string
}>

export type SomaCaseArchiveLimits = Readonly<{
  maxArchiveBytes: number
  maxFileBytes: number
  maxEntries: number
}>

export type SomaCaseArchiveOptions = Readonly<{
  limits?: Partial<SomaCaseArchiveLimits>
  stagingRoot?: string
}>

export type SomaCaseArchiveSummary = Readonly<{
  id: string
  version: string
  title: string
  domain: string
  difficulty: SomaCasePackage['difficulty']
  estimatedMinutes: number
  pricingEligibility: SomaCasePackage['pricingEligibility']
  requiredSkillIds: readonly string[]
  requiredConnectorIds: readonly string[]
}>

export type SomaCaseDataDownloadContract = Readonly<{
  datasetId: string
  name: string
  source: SomaCaseDataManifestDataset['source']
  access: SomaCaseDataManifestDataset['access']
  requiredCredentials: SomaCaseDataManifestDataset['requiredCredentials']
  redistribution: SomaCaseDataManifestDataset['redistribution']
  license: SomaCaseDataManifestDataset['license']
  files: SomaCaseDataManifestDataset['files']
  fetch: SomaCaseDataManifestDataset['fetch']
  checks: SomaCaseDataManifestDataset['checks']
}>

export type SomaCaseArchiveStage = Readonly<{
  stagingDirectory: string
  sourceKind: 'directory' | 'zip'
  casePackage: SomaCasePackage
  summary: SomaCaseArchiveSummary
  dataManifest: SomaCaseDataManifest | null
  dataDownloadContracts: readonly SomaCaseDataDownloadContract[]
  discard: () => Promise<void>
}>

export type SomaCaseArchiveResult =
  | Readonly<{ ok: true; value: SomaCaseArchiveStage }>
  | Readonly<{ ok: false; issues: readonly SomaCaseArchiveIssue[] }>

class SomaCaseArchiveFailure extends Error {
  constructor(readonly issue: SomaCaseArchiveIssue) {
    super(issue.message)
    this.name = 'SomaCaseArchiveFailure'
  }
}

type ZipCentralEntry = Readonly<{
  name: string
  path: string
  isDirectory: boolean
  flags: number
  compression: number
  crc32: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
}>

type ZipCentralDirectory = Readonly<{
  entries: readonly ZipCentralEntry[]
  centralDirectoryOffset: number
}>

const fail = (code: SomaCaseArchiveIssueCode, path: string, message: string): never => {
  throw new SomaCaseArchiveFailure({ code, path, message })
}

const issueFromError = (error: unknown): SomaCaseArchiveIssue => {
  if (error instanceof SomaCaseArchiveFailure) return error.issue
  return {
    code: 'io-error',
    path: '(root)',
    message: error instanceof Error ? error.message : String(error)
  }
}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

const resolveLimits = (options: SomaCaseArchiveOptions): SomaCaseArchiveLimits => {
  const limits: SomaCaseArchiveLimits = {
    ...DEFAULT_SOMA_CASE_ARCHIVE_LIMITS,
    ...options.limits
  }
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 1) {
      fail('invalid-limits', name, `${name} must be a positive safe integer.`)
    }
  }
  if (limits.maxFileBytes > limits.maxArchiveBytes) {
    fail('invalid-limits', 'maxFileBytes', 'maxFileBytes must not exceed maxArchiveBytes.')
  }
  return limits
}

const normalizeArchivePath = (value: string, issuePath: string, isDirectory: boolean): string => {
  if (value.length < 1 || value.length > MAX_RELATIVE_PATH_LENGTH)
    fail('unsafe-path', issuePath, 'Entry path length is invalid.')
  if (value.includes('\\') || value.includes('\0') || /\p{Cc}/u.test(value))
    fail('unsafe-path', issuePath, 'Entry path contains an unsafe character.')
  if (
    value.startsWith('/') ||
    value.startsWith('~') ||
    /^[A-Za-z]:/u.test(value) ||
    /^[A-Za-z]:/u.test(value.replaceAll('/', '\\'))
  )
    fail('unsafe-path', issuePath, 'Entry path must be relative.')

  const withoutTrailingSlash = isDirectory && value.endsWith('/') ? value.slice(0, -1) : value
  if (withoutTrailingSlash.endsWith('/') || withoutTrailingSlash.length === 0)
    fail('unsafe-path', issuePath, 'Entry path must not end with an empty segment.')

  if (withoutTrailingSlash === '.soma-case' || withoutTrailingSlash.startsWith('.soma-case/'))
    fail(
      'unsafe-path',
      issuePath,
      'The .soma-case directory is owned by the importing Project and cannot be supplied by a package.'
    )

  const segments = withoutTrailingSlash.split('/')
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      /[<>:"|?*]/u.test(segment) ||
      segment.endsWith('.') ||
      segment.endsWith(' ')
    )
      fail('unsafe-path', issuePath, 'Entry path contains an unsafe segment.')
  }
  return withoutTrailingSlash
}

const assertNoBundledRawData = (path: string, sizeBytes: number, isDirectory: boolean): void => {
  const normalizedPath = path.toLowerCase()
  if (normalizedPath === 'data') {
    if (!isDirectory) fail('raw-data-bundled', path, 'A file named data is not allowed.')
    return
  }
  if (normalizedPath === 'data/examples') {
    if (!isDirectory)
      fail('raw-data-bundled', path, 'Only a data/examples directory may contain bundled samples.')
    return
  }
  if (normalizedPath.startsWith('data/examples/')) {
    if (sizeBytes > SOMA_CASE_SAMPLE_MAX_BYTES)
      fail('file-too-large', path, 'Example data files must not exceed 1 MiB.')
    return
  }
  if (normalizedPath === 'data/snapshots') {
    if (!isDirectory)
      fail('raw-data-bundled', path, 'The data/snapshots entry must be a directory.')
    return
  }
  if (normalizedPath.startsWith('data/snapshots/')) {
    if (isDirectory) return
    if (!BUNDLED_SNAPSHOT_PATTERN.test(normalizedPath))
      fail(
        'raw-data-bundled',
        path,
        'Bundled snapshots must be CSV, JSON, PDB, TSV, or XML files under data/snapshots/.'
      )
    if (sizeBytes > SOMA_CASE_SNAPSHOT_MAX_BYTES)
      fail(
        'file-too-large',
        path,
        `Bundled snapshots must not exceed ${SOMA_CASE_SNAPSHOT_MAX_BYTES} bytes.`
      )
    return
  }
  if (normalizedPath.startsWith('data/')) {
    if (DATA_CONTRACT_FILES.has(normalizedPath)) return
    fail(
      'raw-data-bundled',
      path,
      'Only data contract files are allowed under data/; raw datasets must stay external.'
    )
  }
  if (
    RAW_DATA_ROOTS.some((root) => normalizedPath === root || normalizedPath.startsWith(`${root}/`))
  )
    fail('raw-data-bundled', path, 'Raw datasets must not be bundled in a Soma case package.')
}

const assertFileLimits = (
  path: string,
  sizeBytes: number,
  totalBytes: number,
  limits: SomaCaseArchiveLimits
): number => {
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0)
    fail('unsupported-entry', path, 'Entry size is invalid.')
  if (sizeBytes > limits.maxFileBytes)
    fail('file-too-large', path, `Entry exceeds the ${limits.maxFileBytes}-byte file limit.`)
  const total = totalBytes + sizeBytes
  if (total > limits.maxArchiveBytes)
    fail(
      'archive-too-large',
      path,
      `Case package exceeds the ${limits.maxArchiveBytes}-byte extracted limit.`
    )
  return total
}

const assertEntryCount = (count: number, path: string, limits: SomaCaseArchiveLimits): void => {
  if (count > limits.maxEntries)
    fail('too-many-entries', path, `Case package exceeds the ${limits.maxEntries} entry limit.`)
}

const rememberPath = (seen: Map<string, string>, path: string, issuePath: string): void => {
  const key = path.toLowerCase()
  const existing = seen.get(key)
  if (existing !== undefined)
    fail('duplicate-entry', issuePath, `Duplicate entry path "${path}" (already "${existing}").`)
  seen.set(key, path)
}

const findZipEndOfCentralDirectory = (buffer: Buffer): number => {
  if (buffer.length < 22)
    return fail('invalid-source', 'archive.zip', 'ZIP end-of-central-directory record is missing.')
  const start = Math.max(0, buffer.length - 0xffff - 22)
  for (let offset = buffer.length - 22; offset >= start; offset--) {
    if (buffer.readUInt32LE(offset) !== ZIP_EOCD_SIGNATURE) continue
    const commentLength = buffer.readUInt16LE(offset + 20)
    if (offset + 22 + commentLength <= buffer.length) return offset
  }
  return fail('invalid-source', 'archive.zip', 'ZIP end-of-central-directory record is missing.')
}

const decodeZipName = (bytes: Buffer, path: string): string => {
  try {
    return ZIP_NAME_DECODER.decode(bytes)
  } catch {
    return fail('unsupported-entry', path, 'ZIP entry names must be valid UTF-8.')
  }
}

const parseZipCentralDirectory = (
  buffer: Buffer,
  limits: SomaCaseArchiveLimits
): ZipCentralDirectory => {
  const eocd = findZipEndOfCentralDirectory(buffer)
  if (eocd + 22 > buffer.length)
    fail('invalid-source', 'archive.zip', 'ZIP end-of-central-directory record is truncated.')
  const diskNumber = buffer.readUInt16LE(eocd + 4)
  const centralDirectoryDisk = buffer.readUInt16LE(eocd + 6)
  const entriesOnDisk = buffer.readUInt16LE(eocd + 8)
  const entryCount = buffer.readUInt16LE(eocd + 10)
  const centralDirectorySize = buffer.readUInt32LE(eocd + 12)
  const centralDirectoryOffset = buffer.readUInt32LE(eocd + 16)
  const commentLength = buffer.readUInt16LE(eocd + 20)

  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== entryCount)
    fail('unsupported-entry', 'archive.zip', 'Multi-disk ZIP archives are not supported.')
  if (eocd + 22 + commentLength !== buffer.length)
    fail('invalid-source', 'archive.zip', 'ZIP archive has trailing or truncated data.')
  if (
    entryCount === ZIP64_SENTINEL_16 ||
    centralDirectorySize === ZIP64_SENTINEL_32 ||
    centralDirectoryOffset === ZIP64_SENTINEL_32
  )
    fail('unsupported-entry', 'archive.zip', 'ZIP64 archives are not supported by this importer.')
  assertEntryCount(entryCount, 'archive.zip', limits)
  if (
    centralDirectoryOffset > buffer.length ||
    centralDirectorySize > buffer.length - centralDirectoryOffset ||
    centralDirectoryOffset + centralDirectorySize !== eocd
  )
    fail('invalid-source', 'archive.zip', 'ZIP central directory is outside the archive.')

  const entries: ZipCentralEntry[] = []
  const seen = new Map<string, string>()
  let offset = centralDirectoryOffset
  let totalBytes = 0
  let bundledSnapshotBytes = 0
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== ZIP_CENTRAL_SIGNATURE)
      fail('invalid-source', `archive.zip#${index}`, 'ZIP central directory entry is invalid.')
    const versionMadeBy = buffer.readUInt16LE(offset + 4)
    const flags = buffer.readUInt16LE(offset + 8)
    const compression = buffer.readUInt16LE(offset + 10)
    const expectedCrc32 = buffer.readUInt32LE(offset + 16)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const uncompressedSize = buffer.readUInt32LE(offset + 24)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const externalAttributes = buffer.readUInt32LE(offset + 38)
    const localHeaderOffset = buffer.readUInt32LE(offset + 42)
    const recordLength = 46 + nameLength + extraLength + commentLength
    if (offset + recordLength > buffer.length)
      fail('invalid-source', `archive.zip#${index}`, 'ZIP central directory entry is truncated.')
    const name = decodeZipName(
      buffer.subarray(offset + 46, offset + 46 + nameLength),
      `archive.zip#${index}`
    )
    if (
      compressedSize === ZIP64_SENTINEL_32 ||
      uncompressedSize === ZIP64_SENTINEL_32 ||
      localHeaderOffset === ZIP64_SENTINEL_32
    )
      fail('unsupported-entry', name, 'ZIP64 entries are not supported by this importer.')
    if ((flags & ZIP_ENCRYPTED_FLAG) !== 0)
      fail('unsupported-entry', name, 'Encrypted ZIP entries are not supported.')
    if ((flags & ~ZIP_UTF8_FLAG) !== 0)
      fail(
        'unsupported-entry',
        name,
        'ZIP entries with data descriptors or unsupported option flags are not allowed.'
      )
    if (compression !== 0 && compression !== 8)
      fail('unsupported-entry', name, 'Only stored and deflated ZIP entries are supported.')
    if (
      localHeaderOffset + 30 > buffer.length ||
      buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_SIGNATURE
    )
      fail('invalid-source', name, 'ZIP local file header is invalid.')

    const hostSystem = versionMadeBy >>> 8
    const unixMode = hostSystem === 3 ? (externalAttributes >>> 16) & 0o170000 : 0
    if (unixMode === 0o120000) fail('symlink-entry', name, 'ZIP symbolic links are not allowed.')
    if ((externalAttributes & 0x400) !== 0)
      fail('symlink-entry', name, 'ZIP reparse point entries are not allowed.')
    if (unixMode !== 0 && unixMode !== 0o100000 && unixMode !== 0o040000)
      fail('unsupported-entry', name, 'ZIP entry is not a regular file or directory.')

    const isDirectory =
      name.endsWith('/') ||
      unixMode === 0o040000 ||
      (externalAttributes & ZIP_DIRECTORY_ATTRIBUTE) !== 0
    const path = normalizeArchivePath(name, name, isDirectory)
    assertNoBundledRawData(path, isDirectory ? 0 : uncompressedSize, isDirectory)
    if (!isDirectory && path.toLowerCase().startsWith('data/snapshots/')) {
      bundledSnapshotBytes += uncompressedSize
      if (bundledSnapshotBytes > SOMA_CASE_SNAPSHOT_TOTAL_MAX_BYTES)
        fail(
          'archive-too-large',
          path,
          `Bundled snapshots must not exceed ${SOMA_CASE_SNAPSHOT_TOTAL_MAX_BYTES} bytes in total.`
        )
    }
    rememberPath(seen, path, name)
    if (!isDirectory) {
      totalBytes = assertFileLimits(path, uncompressedSize, totalBytes, limits)
    }

    entries.push({
      name,
      path,
      isDirectory,
      flags,
      compression,
      crc32: expectedCrc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset
    })
    offset += recordLength
  }
  if (offset !== eocd)
    fail('invalid-source', 'archive.zip', 'ZIP central directory contains unindexed records.')
  return { entries, centralDirectoryOffset }
}

const assertZipPathHierarchy = (entries: readonly ZipCentralEntry[]): void => {
  const kinds = new Map<string, boolean>()
  for (const entry of entries) kinds.set(entry.path.toLowerCase(), entry.isDirectory)
  for (const entry of entries) {
    const segments = entry.path.toLowerCase().split('/')
    for (let length = 1; length < segments.length; length++) {
      if (kinds.get(segments.slice(0, length).join('/')) === false)
        fail('unsafe-path', entry.name, 'ZIP entry would be nested below a file path.')
    }
  }
}

const extractZipFiles = (
  buffer: Buffer,
  directory: ZipCentralDirectory,
  limits: SomaCaseArchiveLimits
): ReadonlyMap<string, Buffer> => {
  const entries = [...directory.entries].sort(
    (left, right) => left.localHeaderOffset - right.localHeaderOffset
  )
  const files = new Map<string, Buffer>()
  let cursor = 0
  let totalBytes = 0

  for (const entry of entries) {
    const localHeaderOffset = entry.localHeaderOffset
    if (localHeaderOffset !== cursor)
      fail(
        'invalid-source',
        entry.name,
        'ZIP archive contains hidden, overlapping or unindexed local records.'
      )
    if (
      localHeaderOffset + 30 > directory.centralDirectoryOffset ||
      buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_SIGNATURE
    )
      fail('invalid-source', entry.name, 'ZIP local file header is invalid.')

    const localFlags = buffer.readUInt16LE(localHeaderOffset + 6)
    const localCompression = buffer.readUInt16LE(localHeaderOffset + 8)
    const localCrc32 = buffer.readUInt32LE(localHeaderOffset + 14)
    const localCompressedSize = buffer.readUInt32LE(localHeaderOffset + 18)
    const localUncompressedSize = buffer.readUInt32LE(localHeaderOffset + 22)
    const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28)
    const localNameStart = localHeaderOffset + 30
    const dataStart = localNameStart + localNameLength + localExtraLength
    const dataEnd = dataStart + localCompressedSize

    if (
      localFlags !== entry.flags ||
      localCompression !== entry.compression ||
      localCrc32 !== entry.crc32 ||
      localCompressedSize !== entry.compressedSize ||
      localUncompressedSize !== entry.uncompressedSize ||
      dataStart > directory.centralDirectoryOffset ||
      dataEnd > directory.centralDirectoryOffset
    )
      fail('invalid-source', entry.name, 'ZIP local header disagrees with the central directory.')

    const localName = decodeZipName(
      buffer.subarray(localNameStart, localNameStart + localNameLength),
      entry.name
    )
    if (localName !== entry.name)
      fail('invalid-source', entry.name, 'ZIP local entry name differs from the central directory.')

    const compressed = buffer.subarray(dataStart, dataEnd)
    let content: Buffer
    if (entry.compression === 0) {
      if (entry.compressedSize !== entry.uncompressedSize)
        fail('invalid-source', entry.name, 'Stored ZIP entry has inconsistent sizes.')
      content = Buffer.from(compressed)
    } else {
      try {
        content = inflateRawSync(compressed, {
          maxOutputLength: Math.max(1, entry.uncompressedSize)
        })
      } catch {
        return fail('invalid-source', entry.name, 'ZIP entry could not be decompressed safely.')
      }
    }
    if (content.length !== entry.uncompressedSize)
      fail('invalid-source', entry.name, 'ZIP entry expanded to an unexpected size.')
    if (crc32(content) >>> 0 !== entry.crc32 >>> 0)
      fail('invalid-source', entry.name, 'ZIP entry failed its CRC-32 integrity check.')

    totalBytes = assertFileLimits(entry.path, content.length, totalBytes, limits)
    if (!entry.isDirectory) files.set(entry.path, content)
    cursor = dataEnd
  }

  if (cursor !== directory.centralDirectoryOffset)
    fail('invalid-source', 'archive.zip', 'ZIP archive contains unindexed local data.')
  return files
}

const copyCaseDirectory = async (
  source: string,
  stagingDirectory: string,
  limits: SomaCaseArchiveLimits
): Promise<void> => {
  const seen = new Map<string, string>()
  let entryCount = 0
  let totalBytes = 0
  let bundledSnapshotBytes = 0

  const visit = async (absolutePath: string, relativePath: string): Promise<void> => {
    const details = await lstat(absolutePath)
    if (details.isSymbolicLink())
      fail(
        'symlink-entry',
        relativePath || '(root)',
        'Symbolic links and junctions are not allowed in Soma case packages.'
      )
    if (!details.isDirectory() && !details.isFile())
      fail(
        'unsupported-entry',
        relativePath || '(root)',
        'Only regular files and directories are allowed.'
      )

    const path = relativePath
      ? normalizeArchivePath(relativePath, relativePath, details.isDirectory())
      : ''
    if (path) {
      entryCount += 1
      assertEntryCount(entryCount, path, limits)
      rememberPath(seen, path, relativePath)
      assertForbiddenPackagePath(path)
      assertNoBundledRawData(path, details.isFile() ? details.size : 0, details.isDirectory())
      if (details.isFile() && path.toLowerCase().startsWith('data/snapshots/')) {
        bundledSnapshotBytes += details.size
        if (bundledSnapshotBytes > SOMA_CASE_SNAPSHOT_TOTAL_MAX_BYTES)
          fail(
            'archive-too-large',
            path,
            `Bundled snapshots must not exceed ${SOMA_CASE_SNAPSHOT_TOTAL_MAX_BYTES} bytes in total.`
          )
      }
    }

    if (details.isDirectory()) {
      if (path)
        await mkdir(join(stagingDirectory, ...path.split('/')), {
          recursive: true,
          mode: 0o700
        })
      const children = (await readdir(absolutePath)).sort()
      for (const child of children) {
        const childRelativePath = path ? `${path}/${child}` : child
        // Directory packages are imported from the same working tree that executes their
        // workflows. Ignore generated caches and local tool state exactly as the packer and
        // runtime content digest do, otherwise a package that passed verification cannot be
        // imported after a real execution.
        if (isGeneratedPackagePath(childRelativePath, child)) continue
        await visit(join(absolutePath, child), childRelativePath)
      }
      return
    }

    totalBytes = assertFileLimits(path, details.size, totalBytes, limits)
    if (details.size <= MAX_PRIVATE_CONTENT_SCAN_BYTES) {
      assertSafePackageText(path, await readFile(absolutePath))
    }
    const destination = join(stagingDirectory, ...path.split('/'))
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
    await copyFile(absolutePath, destination, fsConstants.COPYFILE_EXCL)
  }

  await visit(source, '')
}

const createStagingDirectory = async (options: SomaCaseArchiveOptions): Promise<string> => {
  const stagingRoot = resolve(options.stagingRoot ?? tmpdir())
  await mkdir(stagingRoot, { recursive: true, mode: 0o700 })
  const details = await lstat(stagingRoot)
  if (!details.isDirectory() || details.isSymbolicLink())
    fail('invalid-source', stagingRoot, 'The staging root must be a real directory.')
  const stagingDirectory = await mkdtemp(
    join(await realpath(stagingRoot), SOMA_CASE_IMPORT_STAGING_PREFIX)
  )
  const owner: SomaCaseImportOwner = {
    schemaVersion: 1,
    pid: process.pid,
    startedAt: new Date().toISOString()
  }
  try {
    await writeFile(somaCaseImportOwnerPath(stagingDirectory), JSON.stringify(owner), {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600
    })
    return stagingDirectory
  } catch (error) {
    await removeStagingDirectory(stagingDirectory)
    throw error
  }
}

/**
 * Removes case-import staging left behind by an interrupted process. Call this only after the
 * application has acquired its single-instance lock and before any new import can start.
 * A live owner always protects its staging directory. Unmarked legacy directories are kept until
 * they exceed the stale threshold so a concurrent development instance cannot lose an active
 * import. Files, links, and directories without the private staging prefix are never touched.
 */
export const sweepSomaCaseImportStaging = async (
  stagingRoot: string,
  options: SomaCaseImportStagingSweepOptions = {}
): Promise<number> => {
  const root = resolve(stagingRoot)
  let details
  try {
    details = await lstat(root)
  } catch (error) {
    if (isMissing(error)) return 0
    throw error
  }
  if (!details.isDirectory() || details.isSymbolicLink()) {
    throw new Error('The case import staging root must be a real directory.')
  }

  const resolvedRoot = await realpath(root)
  const now = options.now?.() ?? Date.now()
  const isProcessAlive = options.isProcessAlive ?? defaultIsProcessAlive
  const names = await readdir(resolvedRoot)
  let removed = 0
  for (const name of names) {
    if (!name.startsWith(SOMA_CASE_IMPORT_STAGING_PREFIX)) continue
    if (name.endsWith(SOMA_CASE_IMPORT_OWNER_SUFFIX)) continue
    const candidate = join(resolvedRoot, name)
    let entry
    try {
      entry = await lstat(candidate)
    } catch (error) {
      if (isMissing(error)) continue
      throw error
    }
    // Never follow a link or remove an unrelated file that happens to share the prefix.
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    const ownerPath = somaCaseImportOwnerPath(candidate)
    let ownerDetails
    try {
      ownerDetails = await lstat(ownerPath)
    } catch (error) {
      if (!isMissing(error)) throw error
    }
    if (ownerDetails?.isFile() && !ownerDetails.isSymbolicLink()) {
      const owner = await readSomaCaseImportOwner(ownerPath)
      if (owner && (owner.pid === process.pid || isProcessAlive(owner.pid))) continue
      if (owner) {
        await rm(candidate, { recursive: true, force: true })
        await rm(ownerPath, { force: true })
        removed += 1
        continue
      }
      const ownerAge = now - ownerDetails.mtimeMs
      if (ownerAge < SOMA_CASE_IMPORT_STALE_MS) continue
    } else {
      const directoryAge = now - entry.mtimeMs
      if (directoryAge < SOMA_CASE_IMPORT_STALE_MS) continue
    }
    await rm(candidate, { recursive: true, force: true })
    await rm(ownerPath, { force: true })
    removed += 1
  }

  for (const name of names) {
    if (!name.startsWith(SOMA_CASE_IMPORT_STAGING_PREFIX)) continue
    if (!name.endsWith(SOMA_CASE_IMPORT_OWNER_SUFFIX)) continue
    const ownerPath = join(resolvedRoot, name)
    const stagingDirectory = ownerPath.slice(0, -SOMA_CASE_IMPORT_OWNER_SUFFIX.length)
    try {
      await lstat(stagingDirectory)
      continue
    } catch (error) {
      if (!isMissing(error)) throw error
    }
    let ownerDetails
    try {
      ownerDetails = await lstat(ownerPath)
    } catch (error) {
      if (isMissing(error)) continue
      throw error
    }
    if (!ownerDetails.isFile() || ownerDetails.isSymbolicLink()) continue
    const owner = await readSomaCaseImportOwner(ownerPath)
    if (owner && (owner.pid === process.pid || isProcessAlive(owner.pid))) continue
    if (!owner && now - ownerDetails.mtimeMs < SOMA_CASE_IMPORT_STALE_MS) continue
    await rm(ownerPath, { force: true })
  }
  return removed
}

const readSomaCaseImportOwner = async (path: string): Promise<SomaCaseImportOwner | null> => {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, 'utf8'))
    if (!parsed || typeof parsed !== 'object') return null
    const candidate = parsed as Partial<SomaCaseImportOwner>
    if (
      candidate.schemaVersion !== 1 ||
      typeof candidate.pid !== 'number' ||
      !Number.isSafeInteger(candidate.pid) ||
      Number(candidate.pid) < 1 ||
      typeof candidate.startedAt !== 'string'
    ) {
      return null
    }
    return {
      schemaVersion: 1,
      pid: Number(candidate.pid),
      startedAt: candidate.startedAt
    }
  } catch {
    return null
  }
}

const defaultIsProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'ESRCH') return false
      if (error.code === 'EPERM') return true
    }
    // Liveness is unknown: retaining staging is safer than deleting an active import.
    return true
  }
}

export const clearSomaCaseImportOwner = async (stagingDirectory: string): Promise<void> => {
  await rm(somaCaseImportOwnerPath(stagingDirectory), { force: true })
}

const somaCaseImportOwnerPath = (stagingDirectory: string): string =>
  `${stagingDirectory}${SOMA_CASE_IMPORT_OWNER_SUFFIX}`

const stagedPath = (root: string, path: string): string => join(root, ...path.split('/'))

const loadCasePackage = async (stagingDirectory: string): Promise<SomaCasePackage> => {
  const casePath = stagedPath(stagingDirectory, 'case.yaml')
  let details
  try {
    details = await lstat(casePath)
  } catch (error) {
    if (isMissing(error))
      return fail(
        'missing-case-yaml',
        'case.yaml',
        'A Soma case package must contain case.yaml at its root.'
      )
    throw error
  }
  if (!details.isFile() || details.isSymbolicLink())
    fail('missing-case-yaml', 'case.yaml', 'case.yaml must be a regular file at the package root.')
  if (details.size > SOMA_CASE_MAX_SOURCE_BYTES)
    fail(
      'invalid-case-package',
      'case.yaml',
      `case.yaml exceeds the ${SOMA_CASE_MAX_SOURCE_BYTES}-byte validation limit.`
    )

  const parsed = parseSomaCasePackage(await readFile(casePath, 'utf8'))
  if (!parsed.ok)
    return fail('invalid-case-package', 'case.yaml', formatSomaCasePackageIssues(parsed.issues))
  return parsed.value
}

const assertForbiddenPackagePath = (path: string): void => {
  if (isForbiddenPackagePath(path)) {
    fail(
      'forbidden-package-content',
      path,
      'Case packages must not contain credentials, private keys, author sessions, or runtime state.'
    )
  }
}

const assertSafePackageText = (path: string, content: Buffer): void => {
  if (!PRIVATE_CONTENT_EXTENSIONS.has(extname(path).toLowerCase())) return
  if (content.length > MAX_PRIVATE_CONTENT_SCAN_BYTES) return
  const text = content.toString('utf8')
  if (
    FORBIDDEN_PRIVATE_PATH_PATTERNS.some((pattern) => pattern.test(text)) ||
    FORBIDDEN_SECRET_PATTERNS.some((pattern) => pattern.test(text))
  ) {
    fail(
      'forbidden-package-content',
      path,
      'Case packages must not contain private local paths or credential material.'
    )
  }
}

const assertRequiredPackageLayout = async (root: string): Promise<void> => {
  for (const directory of REQUIRED_PACKAGE_DIRECTORIES) {
    const path = join(root, directory)
    let details
    try {
      details = await lstat(path)
    } catch (error) {
      if (isMissing(error)) {
        fail(
          'missing-required-entry',
          `${directory}/`,
          `A case package must contain the ${directory}/ directory.`
        )
      }
      throw error
    }
    if (!details.isDirectory() || details.isSymbolicLink()) {
      fail(
        'missing-required-entry',
        `${directory}/`,
        `A case package must contain ${directory}/ as a plain directory.`
      )
    }
  }
  const names = await readdir(root)
  const readme =
    names.find((name) => REQUIRED_PACKAGE_README.test(name)) ??
    fail(
      'missing-required-entry',
      'README.md',
      'A case package must contain a README or README.md at its root.'
    )
  const readmeDetails = await lstat(join(root, readme))
  if (!readmeDetails.isFile() || readmeDetails.isSymbolicLink()) {
    fail('missing-required-entry', readme, 'The root README must be a regular file.')
  }
}

const loadDataManifest = async (
  stagingDirectory: string,
  casePackage: SomaCasePackage
): Promise<SomaCaseDataManifest | null> => {
  const manifestPath = casePackage.dataManifest.manifestPath
  let details
  try {
    details = await lstat(stagedPath(stagingDirectory, manifestPath))
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
  if (!details.isFile() || details.isSymbolicLink())
    fail('invalid-data-manifest', manifestPath, 'The data manifest must be a regular file.')
  if (details.size > SOMA_CASE_MAX_SOURCE_BYTES)
    fail(
      'invalid-data-manifest',
      manifestPath,
      `The data manifest exceeds the ${SOMA_CASE_MAX_SOURCE_BYTES}-byte validation limit.`
    )

  const parsed = parseSomaCaseDataManifest(
    await readFile(stagedPath(stagingDirectory, manifestPath), 'utf8')
  )
  if (!parsed.ok)
    return fail('invalid-data-manifest', manifestPath, formatSomaCasePackageIssues(parsed.issues))
  if (parsed.value.caseId !== casePackage.id)
    fail(
      'invalid-data-manifest',
      manifestPath,
      `Data manifest caseId "${parsed.value.caseId}" does not match case.yaml id "${casePackage.id}".`
    )
  return parsed.value
}

type StagedBundledSnapshot = Readonly<{
  path: string
  sizeBytes: number
  sha256: string
}>

const collectBundledSnapshots = async (
  stagingDirectory: string
): Promise<readonly StagedBundledSnapshot[]> => {
  const snapshotsRoot = stagedPath(stagingDirectory, 'data/snapshots')
  let rootDetails
  try {
    rootDetails = await lstat(snapshotsRoot)
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }
  if (!rootDetails.isDirectory() || rootDetails.isSymbolicLink())
    fail('raw-data-bundled', 'data/snapshots', 'data/snapshots must be a real directory.')

  const snapshots: StagedBundledSnapshot[] = []
  const visit = async (directory: string, relativeDirectory: string): Promise<void> => {
    const children = (await readdir(directory, { withFileTypes: true })).sort((left, right) =>
      left.name.localeCompare(right.name, 'en')
    )
    for (const child of children) {
      const archivePath = `${relativeDirectory}/${child.name}`
      const absolutePath = join(directory, child.name)
      if (child.isSymbolicLink())
        fail('symlink-entry', archivePath, 'Bundled snapshots must not contain links.')
      if (child.isDirectory()) {
        await visit(absolutePath, archivePath)
        continue
      }
      if (!child.isFile())
        fail('unsupported-entry', archivePath, 'Bundled snapshots must be regular files.')
      const details = await lstat(absolutePath)
      if (!details.isFile() || details.isSymbolicLink())
        fail('unsupported-entry', archivePath, 'Bundled snapshots must be regular files.')
      snapshots.push({
        path: archivePath,
        sizeBytes: details.size,
        sha256: createHash('sha256')
          .update(await readFile(absolutePath))
          .digest('hex')
      })
    }
  }
  await visit(snapshotsRoot, 'data/snapshots')
  return snapshots.sort((left, right) => left.path.localeCompare(right.path, 'en'))
}

const verifyBundledSnapshotDeclarations = async (
  stagingDirectory: string,
  dataManifest: SomaCaseDataManifest | null
): Promise<void> => {
  const snapshots = await collectBundledSnapshots(stagingDirectory)
  const declared = new Map<string, SomaCaseDataManifestDataset['files'][number]>()
  for (const dataset of dataManifest?.datasets ?? []) {
    for (const file of dataset.files) {
      if (file.bundledPath === undefined) continue
      if (declared.has(file.bundledPath))
        fail(
          'invalid-data-manifest',
          'data/manifest.yaml',
          `A bundled snapshot is declared more than once: ${file.bundledPath}`
        )
      declared.set(file.bundledPath, file)
    }
  }

  if (snapshots.length > 0 && dataManifest === null)
    fail(
      'invalid-data-manifest',
      'data/manifest.yaml',
      'Bundled snapshots require a readable data manifest that declares every snapshot.'
    )

  const actualPaths = new Set(snapshots.map((snapshot) => snapshot.path))
  for (const snapshot of snapshots) {
    const declaration = declared.get(snapshot.path)
    if (declaration === undefined)
      return fail(
        'invalid-data-manifest',
        'data/manifest.yaml',
        `Bundled snapshot is not declared by its data manifest: ${snapshot.path}`
      )
    if (declaration.sizeBytes !== snapshot.sizeBytes)
      fail(
        'invalid-data-manifest',
        'data/manifest.yaml',
        `Bundled snapshot size does not match its declaration: ${snapshot.path}`
      )
    if (declaration.sha256 !== snapshot.sha256)
      fail(
        'invalid-data-manifest',
        'data/manifest.yaml',
        `Bundled snapshot SHA-256 does not match its declaration: ${snapshot.path}`
      )
  }
  for (const declaredPath of declared.keys()) {
    if (!actualPaths.has(declaredPath))
      fail(
        'invalid-data-manifest',
        'data/manifest.yaml',
        `A declared bundled snapshot is missing from the package: ${declaredPath}`
      )
  }
}

const summarizeCase = (casePackage: SomaCasePackage): SomaCaseArchiveSummary => ({
  id: casePackage.id,
  version: casePackage.version,
  title: casePackage.title,
  domain: casePackage.domain,
  difficulty: casePackage.difficulty,
  estimatedMinutes: casePackage.estimatedMinutes,
  pricingEligibility: casePackage.pricingEligibility,
  requiredSkillIds: casePackage.requiredResources.skills.map(({ id }) => id),
  requiredConnectorIds: casePackage.requiredResources.connectors.map(({ id }) => id)
})

const dataDownloadContracts = (
  dataManifest: SomaCaseDataManifest | null
): readonly SomaCaseDataDownloadContract[] =>
  dataManifest?.datasets.map((dataset) => ({
    datasetId: dataset.id,
    name: dataset.name,
    source: dataset.source,
    access: dataset.access,
    requiredCredentials: dataset.requiredCredentials,
    redistribution: dataset.redistribution,
    license: dataset.license,
    files: dataset.files,
    fetch: dataset.fetch,
    checks: dataset.checks
  })) ?? []

export const formatSomaCaseArchiveIssues = (issues: readonly SomaCaseArchiveIssue[]): string =>
  issues.map((issue) => `${issue.path}: ${issue.message}`).join('\n')

const removeStagingDirectory = async (directory: string): Promise<void> => {
  try {
    await rm(directory, { recursive: true, force: true })
  } catch {
    // Preserve the original validation result instead of masking it with a cleanup failure.
  } finally {
    await rm(somaCaseImportOwnerPath(directory), { force: true }).catch(() => undefined)
  }
}

export const importSomaCaseArchive = async (
  source: string,
  options: SomaCaseArchiveOptions = {}
): Promise<SomaCaseArchiveResult> => {
  let stagingDirectory: string | null = null
  try {
    const limits = resolveLimits(options)
    const absoluteSource = resolve(source)
    let sourceDetails
    try {
      sourceDetails = await lstat(absoluteSource)
    } catch (error) {
      if (isMissing(error))
        return fail('invalid-source', source, 'The selected case package does not exist.')
      throw error
    }
    if (sourceDetails.isSymbolicLink())
      fail(
        'source-symlink',
        source,
        'Case packages must be supplied as a directory or zip file, not a link.'
      )

    const sourceKind: SomaCaseArchiveStage['sourceKind'] = sourceDetails.isDirectory()
      ? 'directory'
      : sourceDetails.isFile() && extname(absoluteSource).toLowerCase() === '.zip'
        ? 'zip'
        : fail('unsupported-source', source, 'Only a directory or .zip case package is supported.')

    if (sourceKind === 'zip' && sourceDetails.size > limits.maxArchiveBytes)
      fail(
        'archive-too-large',
        source,
        `Case package exceeds the ${limits.maxArchiveBytes}-byte archive limit.`
      )

    stagingDirectory = await createStagingDirectory(options)
    if (sourceKind === 'directory') {
      const sourceRoot = await realpath(absoluteSource)
      const stagingRoot = await realpath(stagingDirectory)
      const stagingPath = relative(sourceRoot, stagingRoot)
      if (stagingPath === '' || (!stagingPath.startsWith('..') && !isAbsolute(stagingPath)))
        fail(
          'invalid-source',
          source,
          'The staging directory must be outside the source case package.'
        )
      await copyCaseDirectory(absoluteSource, stagingDirectory, limits)
    } else {
      const archive = await readFile(absoluteSource)
      if (archive.length > limits.maxArchiveBytes)
        fail(
          'archive-too-large',
          source,
          `Case package exceeds the ${limits.maxArchiveBytes}-byte archive limit.`
        )
      const directory = parseZipCentralDirectory(archive, limits)
      assertZipPathHierarchy(directory.entries)
      const files = extractZipFiles(archive, directory, limits)
      for (const [path, content] of files) {
        assertForbiddenPackagePath(path)
        assertSafePackageText(path, content)
        const destination = stagedPath(stagingDirectory, path)
        await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
        await writeFile(destination, content, { flag: 'wx', mode: 0o600 })
      }
    }

    const casePackage = await loadCasePackage(stagingDirectory)
    await assertRequiredPackageLayout(stagingDirectory)
    const dataManifest = await loadDataManifest(stagingDirectory, casePackage)
    await verifyBundledSnapshotDeclarations(stagingDirectory, dataManifest)
    const stage = stagingDirectory
    let discarded = false
    const discard = async (): Promise<void> => {
      if (discarded) return
      discarded = true
      await rm(stage, { recursive: true, force: true })
      await rm(somaCaseImportOwnerPath(stage), { force: true })
    }

    return {
      ok: true,
      value: {
        stagingDirectory,
        sourceKind,
        casePackage,
        summary: summarizeCase(casePackage),
        dataManifest,
        dataDownloadContracts: dataDownloadContracts(dataManifest),
        discard
      }
    }
  } catch (error) {
    if (stagingDirectory) await removeStagingDirectory(stagingDirectory)
    return { ok: false, issues: [issueFromError(error)] }
  }
}

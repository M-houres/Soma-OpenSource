import { createHash } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import {
  basename,
  extname,
  isAbsolute,
  relative,
  resolve,
  sep
} from 'node:path'

export const SOMA_CASE_RUN_RECORD_MAX_BYTES = 4 * 1024 * 1024
export const SOMA_CASE_LOG_MAX_BYTES = 256 * 1024
export const SOMA_CASE_DOCUMENT_MAX_BYTES = 2 * 1024 * 1024
export const SOMA_CASE_EXPORT_MAX_FILE_BYTES = 10 * 1024 * 1024
export const SOMA_CASE_EXPORT_MAX_TOTAL_BYTES = 64 * 1024 * 1024
export const SOMA_CASE_EXPORT_MAX_FILES = 2_000
export const SOMA_CASE_LIST_MAX_ENTRIES = 2_000
export const SOMA_CASE_LIST_MAX_DEPTH = 8

export const SOMA_CASE_TEXT_EXTENSIONS = [
  '.bib',
  '.cfg',
  '.cjs',
  '.conf',
  '.csv',
  '.html',
  '.ini',
  '.ipynb',
  '.js',
  '.json',
  '.log',
  '.ltx',
  '.md',
  '.mjs',
  '.ps1',
  '.py',
  '.r',
  '.sh',
  '.sql',
  '.svg',
  '.tex',
  '.toml',
  '.ts',
  '.tsv',
  '.txt',
  '.xml',
  '.yaml',
  '.yml'
] as const

export const SOMA_CASE_EXPORT_EXTENSIONS = [
  ...SOMA_CASE_TEXT_EXTENSIONS,
  '.gif',
  '.jpeg',
  '.jpg',
  '.pdf',
  '.png',
  '.svg',
  '.webp'
] as const
export const SOMA_CASE_EXPORT_BASENAMES = ['COPYING', 'LICENSE', 'NOTICE'] as const

const TEXT_EXTENSION_SET = new Set<string>(SOMA_CASE_TEXT_EXTENSIONS)
const TEXT_BASENAMES = new Set(SOMA_CASE_EXPORT_BASENAMES.map((name) => name.toLowerCase()))
const EXPORT_EXTENSION_SET = new Set<string>(SOMA_CASE_EXPORT_EXTENSIONS)
const SENSITIVE_EXTENSIONS = new Set([
  '.db',
  '.duckdb',
  '.key',
  '.log',
  '.p12',
  '.pem',
  '.pfx',
  '.sqlite',
  '.sqlite3'
])
const SENSITIVE_BASENAMES = new Set([
  '.env',
  'credentials.json',
  'id_ed25519',
  'id_ed25519.pub',
  'id_rsa',
  'id_rsa.pub',
  'secrets.json'
])
const SKIPPED_DIRECTORY_NAMES = new Set([
  '.cache',
  '.git',
  '.soma-case',
  '.venv',
  '__pycache__',
  'node_modules',
  'venv'
])

export type SomaCaseFileAccessCode =
  | 'binary-file'
  | 'file-not-found'
  | 'file-too-large'
  | 'invalid-relative-path'
  | 'log-not-found'
  | 'not-a-directory'
  | 'not-a-file'
  | 'path-escape'
  | 'project-invalid'
  | 'project-not-found'
  | 'run-invalid'
  | 'run-not-found'
  | 'symlink-rejected'
  | 'too-many-entries'
  | 'unsupported-file-type'

export class SomaCaseFileAccessError extends Error {
  constructor(
    readonly code: SomaCaseFileAccessCode,
    readonly path: string,
    message: string
  ) {
    super(message)
    this.name = 'SomaCaseFileAccessError'
  }
}

export type SomaCaseFileMetadata = Readonly<{
  bytes: number
  modifiedAt: string
}>

export type SomaCaseTextReadOptions = Readonly<{
  allowedBasenames?: readonly string[]
  allowedExtensions?: readonly string[]
  maxBytes: number
  missingCode?: SomaCaseFileAccessCode
}>

export type SomaCaseCollectedFile = Readonly<{
  absolutePath: string
  bytes: number
  mediaType: string
  modifiedAt: string
  projectPath: string
  relativePath: string
  textReadable: boolean
}>

export type SomaCaseSkippedEntry = Readonly<{
  path: string
  reason: 'directory-depth-limit' | 'hidden' | 'special-file' | 'symlink'
}>

export type SomaCaseCollectFilesResult = Readonly<{
  files: readonly SomaCaseCollectedFile[]
  skipped: readonly SomaCaseSkippedEntry[]
}>

export type SomaCaseCollectFilesOptions = Readonly<{
  allowMissingRoot?: boolean
  maxDepth?: number
  maxEntries?: number
  onSymlink?: 'reject' | 'skip'
}>

const isMissing = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')

const displayPath = (segments: readonly string[]): string => segments.join('/')

const fileError = (
  code: SomaCaseFileAccessCode,
  path: string,
  message: string
): SomaCaseFileAccessError => new SomaCaseFileAccessError(code, path, message)

export const parseSomaCaseRelativePath = (value: string): readonly string[] => {
  if (value.length === 0 || value.length > 512 || value.trim() !== value) {
    throw fileError(
      'invalid-relative-path',
      value,
      'Path must be a non-empty, unpadded relative POSIX path.'
    )
  }
  if (
    isAbsolute(value) ||
    value.startsWith('/') ||
    value.startsWith('~') ||
    /[\\:\u0000-\u001f\u007f%]/u.test(value)
  ) {
    throw fileError(
      'invalid-relative-path',
      value,
      'Absolute paths, backslashes, drive prefixes, percent escapes and control characters are not allowed.'
    )
  }

  const segments = value.split('/')
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment.length > 255 ||
      segment === '.' ||
      segment === '..' ||
      segment.startsWith('.') ||
      segment.endsWith('.') ||
      segment.endsWith(' ') ||
      /[<>"|?*]/u.test(segment)
    ) {
      throw fileError(
        'invalid-relative-path',
        value,
        `Unsafe path segment "${segment}".`
      )
    }
  }
  return segments
}

export const resolveSomaCasePath = (
  root: string,
  segments: readonly string[]
): string => {
  const target = resolve(root, ...segments)
  const relation = relative(resolve(root), target)
  if (
    !relation ||
    relation === '..' ||
    relation.startsWith(`..${sep}`) ||
    isAbsolute(relation) ||
    relation.split(sep).includes('..')
  ) {
    throw fileError(
      'path-escape',
      displayPath(segments),
      'Path escapes its allowed root.'
    )
  }
  return target
}

export const hashSomaCaseBuffer = (buffer: Buffer): string =>
  createHash('sha256').update(buffer).digest('hex')

export const isSomaCaseTextFile = (path: string): boolean => {
  const extension = extname(path).toLowerCase()
  return TEXT_EXTENSION_SET.has(extension) || TEXT_BASENAMES.has(basename(path).toLowerCase())
}

export const isExportableSomaCaseFile = (path: string): boolean => {
  const name = basename(path).toLowerCase()
  return EXPORT_EXTENSION_SET.has(extname(name)) || TEXT_BASENAMES.has(name)
}

export const isSensitiveSomaCaseFile = (path: string): boolean => {
  const name = basename(path).toLowerCase()
  return (
    SENSITIVE_BASENAMES.has(name) ||
    name.startsWith('.env.') ||
    name.startsWith('secret.') ||
    name.startsWith('secrets.') ||
    SENSITIVE_EXTENSIONS.has(extname(name))
  )
}

export const mediaTypeForSomaCaseFile = (path: string): string => {
  switch (extname(path).toLowerCase()) {
    case '.csv':
      return 'text/csv'
    case '.gif':
      return 'image/gif'
    case '.html':
      return 'text/html'
    case '.jpeg':
    case '.jpg':
      return 'image/jpeg'
    case '.json':
      return 'application/json'
    case '.md':
      return 'text/markdown'
    case '.mjs':
    case '.js':
    case '.cjs':
      return 'text/javascript'
    case '.pdf':
      return 'application/pdf'
    case '.png':
      return 'image/png'
    case '.py':
      return 'text/x-python'
    case '.r':
      return 'text/x-r'
    case '.svg':
      return 'image/svg+xml'
    case '.tsv':
      return 'text/tab-separated-values'
    case '.yaml':
    case '.yml':
      return 'application/yaml'
    case '.webp':
      return 'image/webp'
    default:
      return 'text/plain'
  }
}

export const assertSomaCasePlainDirectory = async (
  path: string,
  missingCode: SomaCaseFileAccessCode = 'project-not-found',
  label = path
): Promise<void> => {
  let details
  try {
    details = await lstat(path)
  } catch (error) {
    if (isMissing(error)) {
      throw fileError(missingCode, label, 'The directory does not exist.')
    }
    throw error
  }
  if (details.isSymbolicLink()) {
    throw fileError('symlink-rejected', label, 'Symbolic links are not accepted.')
  }
  if (!details.isDirectory()) {
    throw fileError('not-a-directory', label, 'Expected a real directory.')
  }
}

export const assertSomaCasePlainDirectoryChain = async (
  root: string,
  segments: readonly string[],
  options: Readonly<{ missingCode?: SomaCaseFileAccessCode }> = {}
): Promise<string> => {
  await assertSomaCasePlainDirectory(root)
  let cursor = resolve(root)
  const traversed: string[] = []

  for (const segment of segments) {
    traversed.push(segment)
    cursor = resolveSomaCasePath(cursor, [segment])
    let details
    try {
      details = await lstat(cursor)
    } catch (error) {
      if (isMissing(error)) {
        throw fileError(
          options.missingCode ?? 'file-not-found',
          displayPath(traversed),
          'The directory does not exist.'
        )
      }
      throw error
    }
    if (details.isSymbolicLink()) {
      throw fileError(
        'symlink-rejected',
        displayPath(traversed),
        'Symbolic links are not accepted.'
      )
    }
    if (!details.isDirectory()) {
      throw fileError(
        'not-a-directory',
        displayPath(traversed),
        'Expected a real directory.'
      )
    }
  }

  return cursor
}

const assertAllowedFileType = (
  path: string,
  display: string,
  options: Pick<SomaCaseTextReadOptions, 'allowedBasenames' | 'allowedExtensions'>
): void => {
  const name = basename(path).toLowerCase()
  const extension = extname(path).toLowerCase()
  const allowedByBase =
    options.allowedBasenames?.some((candidate) => candidate.toLowerCase() === name) ?? false
  const allowedByExtension =
    options.allowedExtensions?.some(
      (candidate) => candidate.toLowerCase() === extension
    ) ?? false
  if (!allowedByBase && !allowedByExtension) {
    throw fileError(
      'unsupported-file-type',
      display,
      `File type ${extension || '(none)'} is not allowed for this operation.`
    )
  }
}

const statSomaCasePath = async (
  root: string,
  segments: readonly string[],
  options: SomaCaseTextReadOptions
): Promise<{ absolutePath: string; details: Awaited<ReturnType<typeof lstat>> }> => {
  const path = displayPath(segments)
  const last = segments[segments.length - 1]
  if (!last) {
    throw fileError('file-not-found', path, 'A file path is required.')
  }
  const parent = segments.slice(0, -1)
  const parentPath = await assertSomaCasePlainDirectoryChain(root, parent, {
    missingCode: options.missingCode ?? 'file-not-found'
  })
  const absolutePath = resolveSomaCasePath(parentPath, [last])
  let details
  try {
    details = await lstat(absolutePath)
  } catch (error) {
    if (isMissing(error)) {
      throw fileError(options.missingCode ?? 'file-not-found', path, 'The file does not exist.')
    }
    throw error
  }
  if (details.isSymbolicLink()) {
    throw fileError('symlink-rejected', path, 'Symbolic links are not accepted.')
  }
  if (!details.isFile()) {
    throw fileError('not-a-file', path, 'Expected a regular file.')
  }
  if (details.size > options.maxBytes) {
    throw fileError(
      'file-too-large',
      path,
      `File is ${details.size} bytes; the limit is ${options.maxBytes} bytes.`
    )
  }
  assertAllowedFileType(absolutePath, path, options)
  return { absolutePath, details }
}

export const statSomaCaseFile = async (
  root: string,
  relativePath: string,
  options: SomaCaseTextReadOptions
): Promise<SomaCaseFileMetadata> => {
  const segments = parseSomaCaseRelativePath(relativePath)
  const { details } = await statSomaCasePath(root, segments, options)
  return { bytes: Number(details.size), modifiedAt: details.mtime.toISOString() }
}

export const statSomaCaseFileWithinRoot = async (
  root: string,
  segments: readonly string[],
  options: SomaCaseTextReadOptions
): Promise<SomaCaseFileMetadata> => {
  const { details } = await statSomaCasePath(root, segments, options)
  return { bytes: Number(details.size), modifiedAt: details.mtime.toISOString() }
}

const readSomaCaseFileBuffer = async (
  root: string,
  segments: readonly string[],
  options: SomaCaseTextReadOptions
): Promise<Buffer> => {
  const { absolutePath, details } = await statSomaCasePath(root, segments, options)
  const noFollow = process.platform === 'win32' ? 0 : fsConstants.O_NOFOLLOW
  let handle
  try {
    handle = await open(absolutePath, fsConstants.O_RDONLY | noFollow)
    const opened = await handle.stat()
    if (!opened.isFile() || opened.isSymbolicLink()) {
      throw fileError('not-a-file', displayPath(segments), 'Expected a regular file.')
    }
    if (opened.size !== details.size || opened.size > options.maxBytes) {
      throw fileError(
        'file-too-large',
        displayPath(segments),
        'The file changed while it was being opened or exceeds the supported size.'
      )
    }
    const buffer = await handle.readFile()
    if (buffer.length !== opened.size) {
      throw fileError(
        'not-a-file',
        displayPath(segments),
        'The file changed while it was being read.'
      )
    }
    return buffer
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

const decodeSomaCaseText = (buffer: Buffer, path: string): string => {
  if (buffer.includes(0)) {
    throw fileError('binary-file', path, 'NUL bytes indicate a binary file.')
  }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    throw fileError('binary-file', path, 'The file is not valid UTF-8 text.')
  }
  let controls = 0
  for (const byte of buffer) {
    if (byte < 32 && byte !== 9 && byte !== 10 && byte !== 13 && byte !== 27) controls += 1
  }
  if (buffer.length > 0 && controls / buffer.length > 0.1) {
    throw fileError('binary-file', path, 'The file contains too many binary control bytes.')
  }
  return text
}

export const readSomaCaseTextFile = async (
  root: string,
  relativePath: string,
  options: SomaCaseTextReadOptions
): Promise<string> => {
  const segments = parseSomaCaseRelativePath(relativePath)
  const buffer = await readSomaCaseFileBuffer(root, segments, options)
  return decodeSomaCaseText(buffer, displayPath(segments))
}

export const readSomaCaseTextFileWithinRoot = async (
  root: string,
  segments: readonly string[],
  options: SomaCaseTextReadOptions
): Promise<string> => {
  const buffer = await readSomaCaseFileBuffer(root, segments, options)
  return decodeSomaCaseText(buffer, displayPath(segments))
}

export const readSomaCaseFileBytes = async (
  root: string,
  relativePath: string,
  options: SomaCaseTextReadOptions
): Promise<Buffer> => {
  const segments = parseSomaCaseRelativePath(relativePath)
  return readSomaCaseFileBuffer(root, segments, options)
}

export const readSomaCaseFileBytesWithinRoot = async (
  root: string,
  segments: readonly string[],
  options: SomaCaseTextReadOptions
): Promise<Buffer> => readSomaCaseFileBuffer(root, segments, options)

const walkSomaCaseFiles = async (
  rootSegments: readonly string[],
  currentSegments: readonly string[],
  depth: number,
  options: Required<
    Pick<
      SomaCaseCollectFilesOptions,
      'allowMissingRoot' | 'maxDepth' | 'maxEntries' | 'onSymlink'
    >
  >,
  state: { entries: number },
  files: SomaCaseCollectedFile[],
  skipped: SomaCaseSkippedEntry[],
  root: string
): Promise<void> => {
  const absolutePath = resolve(root, ...currentSegments)
  let details
  try {
    details = await lstat(absolutePath)
  } catch (error) {
    if (isMissing(error) && depth === 0 && options.allowMissingRoot) return
    if (isMissing(error)) {
      throw fileError('file-not-found', currentSegments.join('/'), 'The path does not exist.')
    }
    throw error
  }

  const projectPath = currentSegments.join('/')
  if (details.isSymbolicLink()) {
    if (options.onSymlink === 'reject') {
      throw fileError('symlink-rejected', projectPath, 'Symbolic links are not accepted.')
    }
    skipped.push({ path: projectPath, reason: 'symlink' })
    return
  }
  if (!details.isDirectory()) {
    throw fileError('not-a-directory', projectPath, 'Expected a directory.')
  }
  if (depth > options.maxDepth) {
    skipped.push({ path: projectPath, reason: 'directory-depth-limit' })
    return
  }

  const entries = await readdir(absolutePath, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    state.entries += 1
    if (state.entries > options.maxEntries) {
      throw fileError(
        'too-many-entries',
        projectPath,
        `Directory traversal exceeded ${options.maxEntries} entries.`
      )
    }
    if (entry.name.startsWith('.') || SKIPPED_DIRECTORY_NAMES.has(entry.name)) {
      skipped.push({
        path: [...currentSegments, entry.name].join('/'),
        reason: 'hidden'
      })
      continue
    }

    const childSegments = [...currentSegments, entry.name]
    const childPath = resolve(root, ...childSegments)
    let childDetails
    try {
      childDetails = await lstat(childPath)
    } catch (error) {
      if (isMissing(error)) continue
      throw error
    }
    if (childDetails.isSymbolicLink()) {
      if (options.onSymlink === 'reject') {
        throw fileError(
          'symlink-rejected',
          childSegments.join('/'),
          'Symbolic links are not accepted.'
        )
      }
      skipped.push({ path: childSegments.join('/'), reason: 'symlink' })
      continue
    }
    if (childDetails.isDirectory()) {
      if (depth + 1 > options.maxDepth) {
        skipped.push({ path: childSegments.join('/'), reason: 'directory-depth-limit' })
        continue
      }
      await walkSomaCaseFiles(
        rootSegments,
        childSegments,
        depth + 1,
        options,
        state,
        files,
        skipped,
        root
      )
      continue
    }
    if (!childDetails.isFile()) {
      skipped.push({ path: childSegments.join('/'), reason: 'special-file' })
      continue
    }

    const relativeSegments = childSegments.slice(rootSegments.length)
    files.push({
      absolutePath: childPath,
      bytes: childDetails.size,
      mediaType: mediaTypeForSomaCaseFile(childPath),
      modifiedAt: childDetails.mtime.toISOString(),
      projectPath: childSegments.join('/'),
      relativePath: relativeSegments.join('/'),
      textReadable: isSomaCaseTextFile(childPath)
    })
  }
}

export const collectSomaCaseFiles = async (
  root: string,
  rootSegments: readonly string[],
  options: SomaCaseCollectFilesOptions = {}
): Promise<SomaCaseCollectFilesResult> => {
  const files: SomaCaseCollectedFile[] = []
  const skipped: SomaCaseSkippedEntry[] = []
  const resolvedOptions = {
    allowMissingRoot: options.allowMissingRoot ?? false,
    maxDepth: options.maxDepth ?? SOMA_CASE_LIST_MAX_DEPTH,
    maxEntries: options.maxEntries ?? SOMA_CASE_LIST_MAX_ENTRIES,
    onSymlink: options.onSymlink ?? 'skip'
  } as const
  await walkSomaCaseFiles(
    rootSegments,
    rootSegments,
    0,
    resolvedOptions,
    { entries: 0 },
    files,
    skipped,
    resolve(root)
  )
  return {
    files: files.sort((left, right) => left.projectPath.localeCompare(right.projectPath)),
    skipped
  }
}

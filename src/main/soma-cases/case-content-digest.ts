import { createHash } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

export const SOMA_CASE_VERIFICATION_RELATIVE_PATH = 'evidence/verification.json'

const MAX_CASE_CONTENT_FILES = 4_096
const MAX_CASE_CONTENT_BYTES = 256 * 1024 * 1024
const IGNORED_DIRECTORY_NAMES = new Set([
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'node_modules',
  'venv'
])
const IGNORED_FILE_NAMES = new Set(['.ds_store', '.verification-variables.json', 'thumbs.db'])
const IGNORED_FILE_PATTERN = /\.(?:pyc|pyo)$/iu

export type SomaCaseContentFile = Readonly<{
  path: string
  bytes: number
  sha256: string
}>

export type SomaCaseContentDigest = Readonly<{
  digest: string
  files: readonly SomaCaseContentFile[]
}>

const normalizedRelativePath = (root: string, path: string): string =>
  relative(root, path).split(sep).join('/')

const isVerificationFile = (path: string): boolean =>
  path.toLowerCase() === SOMA_CASE_VERIFICATION_RELATIVE_PATH

const isExcludedPackagePath = (path: string, name: string): boolean => {
  const lowerName = name.toLowerCase()
  return (
    path === 'data/cache' ||
    path.startsWith('data/cache/') ||
    IGNORED_DIRECTORY_NAMES.has(lowerName) ||
    IGNORED_FILE_NAMES.has(lowerName) ||
    IGNORED_FILE_PATTERN.test(name)
  )
}

const collectFiles = async (
  root: string,
  directory: string,
  files: SomaCaseContentFile[],
  state: { bytes: number }
): Promise<void> => {
  const entries = await readdir(directory, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name, 'en'))

  for (const entry of entries) {
    const absolutePath = join(directory, entry.name)
    const path = normalizedRelativePath(root, absolutePath)
    if (isVerificationFile(path)) continue
    // Raw acquisition caches and local tool state are outside the distributable case-package
    // contract. The packer removes them, so hashing them would make a valid package fail its own
    // execution attestation after import.
    if (isExcludedPackagePath(path, entry.name)) continue

    const details = await lstat(absolutePath)
    if (details.isSymbolicLink()) {
      throw new Error(`Case content digest refuses symbolic link: ${path}`)
    }
    if (details.isDirectory()) {
      await collectFiles(root, absolutePath, files, state)
      continue
    }
    if (!details.isFile()) {
      throw new Error(`Case content digest refuses a special file: ${path}`)
    }

    if (files.length >= MAX_CASE_CONTENT_FILES) {
      throw new Error(`Case content digest exceeds ${MAX_CASE_CONTENT_FILES} files.`)
    }
    state.bytes += details.size
    if (state.bytes > MAX_CASE_CONTENT_BYTES) {
      throw new Error(`Case content digest exceeds ${MAX_CASE_CONTENT_BYTES} bytes.`)
    }

    const content = await readFile(absolutePath)
    files.push({
      path,
      bytes: content.byteLength,
      sha256: createHash('sha256').update(content).digest('hex')
    })
  }
}

/**
 * Hashes the complete case package deterministically. The verification record itself is excluded
 * so it can carry the digest without becoming self-referential. Any other content change, including
 * an evidence file or a workflow script, invalidates the digest.
 */
export const computeSomaCaseContentDigest = async (
  sourceDirectory: string
): Promise<SomaCaseContentDigest> => {
  const files: SomaCaseContentFile[] = []
  await collectFiles(sourceDirectory, sourceDirectory, files, { bytes: 0 })
  files.sort((left, right) => left.path.localeCompare(right.path, 'en'))

  const digest = createHash('sha256')
  digest.update('soma-case-content-v1\0')
  for (const file of files) {
    digest.update(file.path)
    digest.update('\0')
    digest.update(String(file.bytes))
    digest.update('\0')
    digest.update(file.sha256)
    digest.update('\n')
  }
  return { digest: digest.digest('hex'), files }
}

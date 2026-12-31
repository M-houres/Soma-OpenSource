import { decompress, init as initZstd } from '@bokuweb/zstd-wasm'
import AdmZip from 'adm-zip'
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join, win32 } from 'node:path'
import { extract as extractTar, type ReadEntry } from 'tar'
import { zstdDecompressSync } from 'node:zlib'
import { micromambaDiagnosticText } from './provisioner-runtime'

type LockedCondaPackage = {
  url: URL
  file: string
  md5: string
}

export type CondaCacheExtractionResult = {
  extractedPackageCount: number
}

let zstdReady: Promise<void> | undefined

const ensureZstd = (): Promise<void> => {
  zstdReady ??= initZstd()
  return zstdReady
}

const decompressZstd = async (bytes: Uint8Array): Promise<Uint8Array> => {
  if (typeof zstdDecompressSync === 'function') return zstdDecompressSync(bytes)
  await ensureZstd()
  return decompress(bytes)
}

const assertSafeTarEntry = (entry: ReadEntry): void => {
  const path = entry.path.replaceAll('\\', '/')
  const segments = path.split('/')
  if (
    path.startsWith('/') ||
    /^[A-Za-z]:/u.test(path) ||
    segments.includes('..') ||
    !['File', 'Directory'].includes(entry.type)
  ) {
    throw new Error(`unsafe conda package entry: ${entry.path}`)
  }
}

const extractTarBytes = async (bytes: Uint8Array, destination: string): Promise<void> => {
  let unsafeEntry: Error | undefined
  await extractTar({
    input: bytes,
    cwd: destination,
    preservePaths: false,
    strict: true,
    filter: (_path, entry) => {
      try {
        assertSafeTarEntry(entry)
        return true
      } catch (error) {
        unsafeEntry = error instanceof Error ? error : new Error(String(error))
        return false
      }
    }
  })
  if (unsafeEntry) throw unsafeEntry
}

const lockedCondaPackages = (lockText: string): LockedCondaPackage[] => {
  const packages = lockText
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => /^https?:\/\//u.test(line))
    .flatMap((line): LockedCondaPackage[] => {
      const [rawUrl, rawMd5 = ''] = line.split('#')
      const url = new URL(rawUrl)
      const file = decodeURIComponent(url.pathname.split('/').at(-1) ?? '')
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        !file ||
        file.includes('/') ||
        file.includes('\\') ||
        !/^[0-9a-f]{32}$/iu.test(rawMd5)
      ) {
        throw new Error(`runtime pack lock contains a malformed package entry: ${line}`)
      }
      return file.endsWith('.conda') ? [{ url, file, md5: rawMd5.toLowerCase() }] : []
    })

  if (packages.length === 0) {
    throw new Error('runtime pack lock contains no .conda package entries')
  }
  return packages
}

const cacheDirectoryForUrl = (cacheRoot: string, url: URL, fileName: string): string => {
  const pathSegments = url.pathname.split('/').filter(Boolean)
  pathSegments.pop()
  pathSegments.push(fileName.replace(/\.conda$/u, ''))
  const directory = win32.join(cacheRoot, url.protocol.slice(0, -1), url.hostname, ...pathSegments)
  const relativeDirectory = win32.relative(win32.resolve(cacheRoot), win32.resolve(directory))
  if (
    relativeDirectory === '' ||
    relativeDirectory === '..' ||
    relativeDirectory.startsWith(`..${win32.sep}`) ||
    win32.isAbsolute(relativeDirectory)
  ) {
    throw new Error(`conda package URL escapes the managed cache: ${url.toString()}`)
  }
  return directory
}

const zstdEntry = (archive: AdmZip, prefix: 'pkg' | 'info', fileName: string): Uint8Array => {
  const entry = archive
    .getEntries()
    .find(
      (candidate) =>
        candidate.entryName.startsWith(`${prefix}-`) && candidate.entryName.endsWith('.tar.zst')
    )
  if (!entry) throw new Error(`${fileName} is missing its ${prefix} archive`)
  return entry.getData()
}

/**
 * Some Windows security filters reject DLL materialization by micromamba even though the archived
 * bytes are valid. Extract the verified .conda payload through Node instead, preserving the exact
 * URL-derived cache layout micromamba expects. Micromamba then performs its normal prefix linking
 * without attempting the blocked extraction.
 */
export const extractCondaPackagesIntoCache = async (
  packageSourceDir: string,
  lockPath: string,
  cacheRoot: string,
  onExtracted?: (completed: number, total: number) => void
): Promise<CondaCacheExtractionResult> => {
  const packages = lockedCondaPackages(await fs.readFile(lockPath, 'utf8'))
  const resolvedCacheRoot = win32.resolve(cacheRoot)

  for (const [index, pkg] of packages.entries()) {
    const sourcePath = join(packageSourceDir, pkg.file)
    const sourceBytes = await fs.readFile(sourcePath)
    const digest = createHash('md5').update(sourceBytes).digest('hex')
    if (digest !== pkg.md5) {
      throw new Error(`runtime pack tarball failed md5 verification: ${pkg.file}`)
    }

    const destination = cacheDirectoryForUrl(resolvedCacheRoot, pkg.url, pkg.file)
    await fs.mkdir(destination, { recursive: true })
    const archive = new AdmZip(sourceBytes)
    for (const prefix of ['pkg', 'info'] as const) {
      const tarBytes = await decompressZstd(zstdEntry(archive, prefix, pkg.file))
      // Meta packages can carry a zero-filled package tar. Their info archive still records the
      // package, so there is no payload to extract into the cache directory.
      if (!tarBytes.some((byte) => byte !== 0)) continue
      await extractTarBytes(tarBytes, destination)
    }
    onExtracted?.(index + 1, packages.length)
  }

  return { extractedPackageCount: packages.length }
}

export const isWindowsCondaExtractionFailure = (
  error: unknown,
  platform: NodeJS.Platform
): boolean => {
  if (platform !== 'win32') return false
  const message = micromambaDiagnosticText(error)
  return (
    /Can't create/iu.test(message) &&
    /(?:Error when extracting package|incorrect downloads|\.dll(?:'|\\|$))/iu.test(message)
  )
}

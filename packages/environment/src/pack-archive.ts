import { compress, decompress, init as initZstd } from '@bokuweb/zstd-wasm'
import { create as createTar, extract as extractTar, type ReadEntry } from 'tar'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { createZstdDecompress } from 'node:zlib'

let zstdReady: Promise<void> | undefined

const ensureZstd = (): Promise<void> => {
  zstdReady ??= initZstd()
  return zstdReady
}

const assertSafeEntry = (entry: ReadEntry): void => {
  const path = entry.path.replaceAll('\\', '/')
  const segments = path.split('/')
  if (
    path.startsWith('/') ||
    /^[A-Za-z]:/.test(path) ||
    segments.includes('..') ||
    !['File', 'Directory'].includes(entry.type)
  ) {
    throw new Error(`unsafe runtime pack entry: ${entry.path}`)
  }
}

const tarDirectory = async (sourceDir: string): Promise<Buffer> => {
  const stream = createTar({ cwd: sourceDir, portable: true }, ['.'])
  return Buffer.from(await new Response(stream).arrayBuffer())
}

// Throwing from the filter would escape tar's stream machinery as an uncaught exception, so the
// error is retained and re-thrown by the caller after extraction settles.
const filterSafeEntry = (onUnsafe: (error: Error) => void) => (_path: string, entry: ReadEntry) => {
  try {
    assertSafeEntry(entry)
    return true
  } catch (error) {
    onUnsafe(error instanceof Error ? error : new Error(String(error)))
    return false
  }
}

// Streaming decode: read -> native zstd decompress -> tar extractor. Nothing ever holds the whole
// compressed file or the whole decompressed tar in memory (the R pack is ~345 MB compressed, and the
// buffered path below would keep compressed + decompressed + a tar copy resident, spiking the Electron
// main process past ~1 GB RSS). Keeps memory flat regardless of pack size.
const untarStream = async (archivePath: string, destDir: string): Promise<void> => {
  await mkdir(destDir, { recursive: true })
  let unsafeEntry: Error | undefined
  const tarInput = createReadStream(archivePath).pipe(createZstdDecompress())
  await extractTar({
    input: Readable.toWeb(tarInput) as ReadableStream<Uint8Array>,
    cwd: destDir,
    preservePaths: false,
    strict: true,
    filter: filterSafeEntry((error) => {
      unsafeEntry = error
    })
  })
  if (unsafeEntry) throw unsafeEntry
}

// Fallback for a runtime whose Node lacks native zstd streaming (node:zlib createZstdDecompress).
// Decodes in memory via the wasm codec — correct but memory-heavy, so only used when streaming is
// unavailable.
const untarBuffer = async (tarBytes: Uint8Array, destDir: string): Promise<void> => {
  await mkdir(destDir, { recursive: true })
  let unsafeEntry: Error | undefined
  await extractTar({
    input: tarBytes,
    cwd: destDir,
    preservePaths: false,
    strict: true,
    filter: filterSafeEntry((error) => {
      unsafeEntry = error
    })
  })
  if (unsafeEntry) throw unsafeEntry
}

// The pack codec is intentionally independent of the host's tar/zstd binaries. The same archive
// shape is used by staging and by the packaged app: a tar stream compressed with zstd.
export const createPackArchive = async (sourceDir: string, archivePath: string): Promise<void> => {
  await ensureZstd()
  const tarBytes = await tarDirectory(sourceDir)
  await writeFile(archivePath, Buffer.from(compress(tarBytes, 10)))
}

export const extractPackArchive = async (archivePath: string, destDir: string): Promise<void> => {
  // Prefer native streaming zstd (Electron's Node ≥22.15 has it); fall back to the in-memory wasm codec
  // only where it is unavailable, so a large pack never OOMs the main process on the common path.
  if (typeof createZstdDecompress === 'function') {
    await untarStream(archivePath, destDir)
    return
  }
  await ensureZstd()
  await untarBuffer(decompress(await readFile(archivePath)), destDir)
}

export type PackArchiveDeps = {
  extract?: (archivePath: string, destDir: string) => Promise<void>
}

export const extractPackArchiveWithDeps = (
  archivePath: string,
  destDir: string,
  deps: PackArchiveDeps = {}
): Promise<void> => (deps.extract ?? extractPackArchive)(archivePath, destDir)

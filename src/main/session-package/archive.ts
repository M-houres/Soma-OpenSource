import { z } from 'zod'
import { createReadStream, createWriteStream, type ReadStream } from 'node:fs'
import { lstat, mkdir, open, readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { finished, pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { entries as readTarEntries, Header, Pax } from 'tar'
import {
  filterInactivePackageIntroduction,
  getPackageIntroduction,
  hasExtendedPackageAttachmentCapacity,
  hasNestedPackageAttachmentFolders,
  hasPackageConnectorArchives,
  hasPackageResources,
  isArchivedPackageAttachmentName,
  packageAttachmentIndexSchema,
  type PackageAttachmentIndex
} from '../../shared/package-attachment'
import {
  PACKAGE_MAX_BYTES,
  PACKAGE_MAX_FILE_BYTES,
  PACKAGE_RO_CRATE_METADATA,
  classifySessionPackageRequiredFeatures,
  sessionPackageManifestSchema,
  type SessionPackageManifest
} from '../../shared/session-package'
import { MAX_UPLOAD_FILE_BYTES } from '../../shared/uploads'
import { readFileWithinLimit } from '@aipoch/durable-files'
import { resolveStorageKey } from '../artifacts/provenance-storage'
import { digestFileWithinBudget } from '../bounded-file-io'
import { pacedFileTransform } from '../file-io-pacing'
import { assertPackageCapacity, packageCapacityChecker } from './capacity'

// Keep this diagnostic stable across the inspection worker's error-message boundary.
export const PACKAGE_REQUIRES_UPDATE = 'Session package requires a newer version of Soma.'
const compatibilityHeaderSchema = z.object({
  format: z.literal('open-science-session'),
  schemaVersion: z.number().int().positive(),
  requiredFeatures: z.array(z.string().min(1)).optional()
})
const assertPackageCompatibility = (value: unknown): void => {
  const header = compatibilityHeaderSchema.safeParse(value)
  if (!header.success) return // Malformed/foreign packages retain normal validation errors.
  const schemaUnsupported =
    header.data.schemaVersion > sessionPackageManifestSchema.shape.schemaVersion.value
  const features = classifySessionPackageRequiredFeatures(header.data.requiredFeatures)
  if (!schemaUnsupported && features.unsupported.length === 0) return
  const details = [
    ...(schemaUnsupported
      ? [
          `Package schema ${header.data.schemaVersion} is newer than supported schema ${sessionPackageManifestSchema.shape.schemaVersion.value}.`
        ]
      : []),
    ...(features.unsupported.length
      ? [`Unsupported required features: ${features.unsupported.join(', ')}.`]
      : [])
  ]
  throw new Error(`${PACKAGE_REQUIRES_UPDATE} ${details.join(' ')}`)
}

export const PACKAGE_MAX_JSON_BYTES = 256 * 1024 ** 2
const MAX_MANIFEST_BYTES = 8 * 1024 ** 2
const MAX_ENTRIES = 10004 + 1 + 1050
const ENTRY_PATH =
  /^(manifest\.json|session\.json|records\.json|ro-crate-metadata\.json|README\.md|objects\/[a-f0-9]{64})$/
const ATTACHMENT_DIRECTORY = 'attachment/'
const ATTACHMENT_INDEX_PATH = 'attachment/attachment.json'
const isAttachmentEntryPath = (name: string): boolean =>
  name === ATTACHMENT_DIRECTORY ||
  name === ATTACHMENT_INDEX_PATH ||
  (name.startsWith('attachment/') &&
    isArchivedPackageAttachmentName(name.slice('attachment/'.length)))

export const readPackageAttachmentIndex = async (
  directory: string,
  signal: AbortSignal | undefined,
  expected?: Pick<SessionPackageManifest['source'], 'projectId' | 'sessionId'>
): Promise<PackageAttachmentIndex> => {
  const attachmentDirectory = join(directory, 'attachment')
  await assertPackageSourcePath(directory, ATTACHMENT_INDEX_PATH)
  const index = packageAttachmentIndexSchema.parse(
    await readPackageJson(join(directory, ATTACHMENT_INDEX_PATH))
  )
  if (
    expected &&
    (index.projectId !== expected.projectId || index.sessionId !== expected.sessionId)
  )
    throw new Error('Session package attachment ownership is invalid.')
  if (!index.files.length && !index.resourceReferences?.length)
    throw new Error('Empty session package attachment index.')
  const expectedNames = new Set([
    'attachment.json',
    ...index.files.map(({ name }) => name.normalize('NFC'))
  ])
  const children = await readdir(attachmentDirectory, { withFileTypes: true })
  if (
    children.length !== expectedNames.size ||
    children.some((child) => !child.isFile() || !expectedNames.has(child.name.normalize('NFC')))
  )
    throw new Error('Session package attachment index is incomplete.')
  for (const file of index.files) {
    const path = join(attachmentDirectory, file.name)
    signal?.throwIfAborted()
    const details = await lstat(path)
    if (
      !details.isFile() ||
      details.size !== file.size ||
      (await fileChecksum(path, signal)) !== file.sha256
    )
      throw new Error('Session package attachment checksum or size mismatch.')
  }
  const selected = filterInactivePackageIntroduction(index)
  if (selected !== index)
    throw new Error('Session package contains an unselected introduction file.')
  return selected
}

const assertPackageAttachmentFeatures = (
  manifest: SessionPackageManifest,
  index: PackageAttachmentIndex
): void => {
  const features = new Set<string>(manifest.requiredFeatures ?? [])
  const html = index.introductionFormat === 'html' && Boolean(getPackageIntroduction(index))
  if (features.has('attachment-introduction-html-v1') !== html)
    throw new Error('Session package HTML introduction declaration is invalid.')
  if (features.has('attachment-resources-v1') !== hasPackageResources(index))
    throw new Error('Session package attachment resource declaration is invalid.')
  if (features.has('attachment-connector-zip-v1') !== hasPackageConnectorArchives(index))
    throw new Error('Session package Connector archive declaration is invalid.')
  if (features.has('attachment-folders-v1') !== hasNestedPackageAttachmentFolders(index))
    throw new Error('Session package attachment folder declaration is invalid.')
  if (features.has('attachment-capacity-v1') !== hasExtendedPackageAttachmentCapacity(index))
    throw new Error('Session package attachment capacity declaration is invalid.')
}

// The configured root may itself use a platform alias (/var -> /private/var). Below that owned
// root, reject links at every level so a Notebook directory cannot include unrelated local data.
export const assertPackageSourcePath = async (root: string, key: string): Promise<void> => {
  resolveStorageKey(root, key)
  const segments = key.split('/')
  for (let length = 1; length <= segments.length; length++) {
    const info = await lstat(join(root, ...segments.slice(0, length)))
    if (info.isSymbolicLink() || (!info.isDirectory() && !info.isFile()))
      throw new Error('Session package source contains a link or special file.')
  }
}

export const fileChecksum = async (path: string, signal?: AbortSignal): Promise<string> =>
  (await digestFileWithinBudget(path, PACKAGE_MAX_BYTES, signal)).checksum

export const readPackageJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFileWithinLimit(path, PACKAGE_MAX_JSON_BYTES)) as unknown

export const writePackageArchive = async (
  directory: string,
  path: string,
  signal?: AbortSignal
): Promise<void> => {
  const manifest = sessionPackageManifestSchema.parse(
    await readPackageJson(join(directory, 'manifest.json'))
  )
  // The manifest keeps one logical entry per storage key. The archive stores each shared object once.
  const entriesByPath = new Map<
    string,
    Pick<SessionPackageManifest['inventory'][number], 'path' | 'sizeBytes' | 'checksum'> & {
      storageKey?: string
    }
  >()
  const addEntry = (
    entry: Pick<SessionPackageManifest['inventory'][number], 'path' | 'sizeBytes' | 'checksum'> & {
      storageKey?: string
    }
  ): void => {
    const existing = entriesByPath.get(entry.path)
    if (!existing) {
      entriesByPath.set(entry.path, entry)
      return
    }
    if (
      !manifest.requiredFeatures?.includes('content-dedupe') ||
      !entry.storageKey ||
      !existing.storageKey ||
      existing.storageKey === entry.storageKey ||
      existing.sizeBytes !== entry.sizeBytes ||
      existing.checksum !== entry.checksum
    )
      throw new Error('Session package inventory contains duplicate entries.')
  }
  addEntry({
    path: 'manifest.json',
    sizeBytes: (await stat(join(directory, 'manifest.json'))).size,
    checksum: await fileChecksum(join(directory, 'manifest.json'), signal)
  })
  for (const entry of manifest.inventory) addEntry(entry)
  if (manifest.requiredFeatures?.includes('attachment')) {
    const attachmentIndex = await readPackageAttachmentIndex(directory, signal, manifest.source)
    assertPackageAttachmentFeatures(manifest, attachmentIndex)
    addEntry({
      path: ATTACHMENT_INDEX_PATH,
      sizeBytes: (await stat(join(directory, ATTACHMENT_INDEX_PATH))).size,
      checksum: await fileChecksum(join(directory, ATTACHMENT_INDEX_PATH), signal)
    })
    for (const file of attachmentIndex.files)
      addEntry({
        path: `attachment/${file.name}`,
        sizeBytes: file.size,
        checksum: file.sha256
      })
  }
  const entries = [...entriesByPath.values()]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((entry) => {
      const header = new Header({
        path: entry.path,
        type: 'File',
        size: entry.sizeBytes,
        mode: 0o644
      })
      const block = Buffer.alloc(512)
      const pax = header.encode(block)
        ? new Pax({ path: entry.path, size: entry.sizeBytes }).encode()!
        : Buffer.alloc(0)
      return { ...entry, header: Buffer.concat([pax, block]) }
    })
  const tarBytes = entries.reduce(
    (sum, entry) => sum + entry.header.length + Math.ceil(entry.sizeBytes / 512) * 512,
    1024
  )
  // zlib deflateBound for windowBits=15, memLevel=8 and an 18-byte gzip wrapper.
  // Use division, not JS's 32-bit shifts: packages can exceed 4 GiB.
  // https://github.com/madler/zlib/blob/v1.3.1/deflate.c#L827-L830
  const archiveBound =
    tarBytes +
    Math.floor(tarBytes / 4096) +
    Math.floor(tarBytes / 16384) +
    Math.floor(tarBytes / 33554432) +
    25
  await assertPackageCapacity(dirname(path), archiveBound)
  let source: ReadStream | undefined
  try {
    await pipeline(
      // tar.Pack does not close its child file readers when destroyed. Own the Node reader,
      // retaining tar's Header/PAX encoders for the fixed, manifest-owned regular files.
      async function* ({ signal: streamSignal } = { signal }): AsyncGenerator<Buffer> {
        for (const entry of entries) {
          streamSignal?.throwIfAborted()
          const file = join(directory, entry.path)
          const metadata = await lstat(file)
          streamSignal?.throwIfAborted()
          if (!metadata.isFile() || metadata.size !== entry.sizeBytes)
            throw new Error('Invalid or changed package source file.')
          yield entry.header
          source = createReadStream(file, { signal: streamSignal, highWaterMark: 64 * 1024 })
          let bytes = 0
          for await (const chunk of source) {
            bytes += chunk.byteLength
            if (bytes > metadata.size)
              throw new Error('Package source file changed during compression.')
            yield chunk
          }
          if (bytes !== metadata.size)
            throw new Error('Package source file changed during compression.')
          const padding = (512 - (bytes % 512)) % 512
          if (padding) yield Buffer.alloc(padding)
        }
        yield Buffer.alloc(1024)
      },
      pacedFileTransform(signal),
      // Asynchronous zlib work keeps compression off the main event loop.
      createGzip({ level: 1, windowBits: 15, memLevel: 8 }),
      pacedFileTransform(signal),
      createWriteStream(path, { flags: 'wx' }),
      { signal }
    )
  } finally {
    // A pipeline failure can settle before an in-flight filesystem read closes. Await that
    // close before its caller removes staging files or releases the source Session.
    if (source) {
      source.destroy()
      await finished(source, { cleanup: true }).catch(() => undefined)
    }
  }
  if ((await stat(path)).size > PACKAGE_MAX_BYTES)
    throw new Error('Session package exceeds the archive limit.')
}

// Extraction only creates fixed ASCII names in a freshly allocated private directory. Source
// filenames and storage paths never become tar entry names. Validate the complete manifest before
// publishing any Project, Session or file authority.
export const readPackageArchive = async (
  path: string,
  directory: string,
  signal?: AbortSignal
): Promise<SessionPackageManifest> => {
  const input = await open(path, 'r')
  try {
    const metadata = await input.stat()
    if (!metadata.isFile() || metadata.size > PACKAGE_MAX_BYTES)
      throw new Error('Session package exceeds the archive limit.')
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const checkCapacity = await packageCapacityChecker(directory)
    const entries = new Set<string>()
    let total = 0
    let unknownEntries = false
    const source = input.createReadStream({ highWaterMark: 16 * 1024, signal })
    const archiveEntries = readTarEntries(source, {
      strict: true,
      maxMetaEntrySize: MAX_MANIFEST_BYTES,
      platform: 'posix'
    })
    try {
      for await (const entry of archiveEntries) {
        signal?.throwIfAborted()
        const name = entry.path
        const isDirectory = entry.type === 'Directory'
        const limit =
          name === 'manifest.json'
            ? MAX_MANIFEST_BYTES
            : name === ATTACHMENT_INDEX_PATH ||
                (!name.startsWith('attachment/') && name.endsWith('.json'))
              ? PACKAGE_MAX_JSON_BYTES
              : name.startsWith('attachment/')
                ? MAX_UPLOAD_FILE_BYTES
                : PACKAGE_MAX_FILE_BYTES
        total += entry.size
        if (
          entries.has(name) ||
          entries.size >= MAX_ENTRIES ||
          (!isDirectory && entry.type !== 'File') ||
          name.length > 2048 ||
          !Number.isSafeInteger(entry.size) ||
          entry.size < 0 ||
          entry.size > limit ||
          total > PACKAGE_MAX_BYTES
        ) {
          throw new Error('Session package contains an unsafe, duplicate or oversized entry.')
        }
        checkCapacity(total)
        entries.add(name)
        if (
          isDirectory
            ? name !== 'objects/' && name !== ATTACHMENT_DIRECTORY
            : !ENTRY_PATH.test(name) && !isAttachmentEntryPath(name)
        ) {
          // Never extract unknown entries. Read the manifest before choosing an incompatibility
          // diagnostic, including archives whose future metadata precedes manifest.json.
          unknownEntries = true
          continue
        }
        const file = join(directory, name)
        if (isDirectory) {
          await mkdir(file, { recursive: true, mode: 0o700 })
          continue
        }
        await mkdir(dirname(file), { recursive: true, mode: 0o700 })
        signal?.throwIfAborted()
        await pipeline(
          Readable.fromWeb(entry.body as Parameters<typeof Readable.fromWeb>[0]),
          pacedFileTransform(signal),
          createWriteStream(file, { flags: 'wx', mode: 0o600 }),
          { signal }
        )
        if (name === 'manifest.json')
          assertPackageCompatibility(
            JSON.parse(await readFileWithinLimit(file, MAX_MANIFEST_BYTES))
          )
      }
    } catch (error) {
      source.destroy()
      throw error
    } finally {
      source.destroy()
    }
    if (unknownEntries)
      throw new Error('Session package contains an unsafe, duplicate or oversized entry.')
    return await validatePackageDirectory(directory, signal, entries)
  } finally {
    await input.close()
  }
}

export const validatePackageDirectory = async (
  directory: string,
  signal?: AbortSignal,
  entries?: Set<string>
): Promise<SessionPackageManifest> => {
  const rawManifest: unknown = JSON.parse(
    await readFileWithinLimit(join(directory, 'manifest.json'), MAX_MANIFEST_BYTES)
  )
  assertPackageCompatibility(rawManifest)
  const manifest = sessionPackageManifestSchema.parse(rawManifest)
  const declared = new Set(['manifest.json', 'objects/'])
  const attachmentDirectory = await lstat(join(directory, 'attachment')).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    }
  )
  const attachmentRequired = Boolean(manifest.requiredFeatures?.includes('attachment'))
  if (
    Boolean(attachmentDirectory) !== attachmentRequired ||
    attachmentDirectory?.isDirectory() === false
  )
    throw new Error('Session package attachment declaration is invalid.')
  if (attachmentRequired) {
    const index = await readPackageAttachmentIndex(directory, signal, manifest.source)
    assertPackageAttachmentFeatures(manifest, index)
    declared.add(ATTACHMENT_DIRECTORY)
    declared.add(ATTACHMENT_INDEX_PATH)
    for (const file of index.files) declared.add(`attachment/${file.name}`)
  } else if (manifest.requiredFeatures?.some((feature) => feature.startsWith('attachment-'))) {
    throw new Error('Session package attachment declaration is invalid.')
  }
  // Duplicate inventory paths are valid only as content-dedupe aliases with identical bytes.
  const contentPaths = new Map<
    string,
    Pick<SessionPackageManifest['inventory'][number], 'sizeBytes' | 'checksum' | 'storageKey'>
  >()
  // Content-dedupe aliases share one physical object. Verify its bytes once per validation while
  // still checking every logical entry's path, size and declared checksum below.
  const fileDigests = new Map<string, Promise<string>>()
  const checksumFor = (file: string): Promise<string> => {
    const existing = fileDigests.get(file)
    if (existing) return existing
    const pending = fileChecksum(file, signal)
    fileDigests.set(file, pending)
    return pending
  }
  const metadata = manifest.inventory.filter((entry) => entry.path === PACKAGE_RO_CRATE_METADATA)
  if (
    Boolean(manifest.requiredFeatures?.includes('ro-crate')) !== (metadata.length === 1) ||
    metadata.some((entry) => entry.kind !== 'metadata' || entry.storageKey !== undefined) ||
    manifest.inventory.some(
      (entry) => entry.kind === 'metadata' && entry.path !== PACKAGE_RO_CRATE_METADATA
    )
  )
    throw new Error('RO-Crate package capability declaration is invalid.')
  if (
    manifest.inventory.reduce((sum, entry) => sum + (entry.storageKey ? entry.sizeBytes : 0), 0) >
    PACKAGE_MAX_BYTES
  )
    throw new Error('Session package exceeds the reconstructed content limit.')
  for (const entry of manifest.inventory) {
    const existing = contentPaths.get(entry.path)
    if (declared.has(entry.path)) {
      if (
        !existing ||
        !manifest.requiredFeatures?.includes('content-dedupe') ||
        !entry.storageKey ||
        !existing.storageKey ||
        existing.storageKey === entry.storageKey ||
        existing.sizeBytes !== entry.sizeBytes ||
        existing.checksum !== entry.checksum
      )
        throw new Error('Session package inventory contains duplicate entries.')
    } else {
      contentPaths.set(entry.path, entry)
    }
    declared.add(entry.path)
    const file = join(directory, entry.path)
    await assertPackageSourcePath(directory, entry.path)
    const details = await lstat(file)
    if (
      !details.isFile() ||
      details.size !== entry.sizeBytes ||
      (await checksumFor(file)) !== entry.checksum
    ) {
      throw new Error('Session package content checksum or size mismatch.')
    }
  }
  if (
    !declared.has('session.json') ||
    !declared.has('records.json') ||
    !declared.has('README.md') ||
    (entries && [...entries].some((name) => !declared.has(name)))
  ) {
    throw new Error('Session package inventory is incomplete.')
  }
  return manifest
}

export const packageEntry = async (
  directory: string,
  path: string,
  kind: SessionPackageManifest['inventory'][number]['kind'],
  signal?: AbortSignal
): Promise<SessionPackageManifest['inventory'][number]> => ({
  path,
  kind,
  sizeBytes: (await stat(join(directory, path))).size,
  checksum: await fileChecksum(join(directory, path), signal)
})

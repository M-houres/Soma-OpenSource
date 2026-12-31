import { createHash, randomUUID } from 'node:crypto'
import { constants, createReadStream, createWriteStream, type Dirent, type Stats } from 'node:fs'
import {
  chmod,
  cp,
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  statfs,
  writeFile
} from 'node:fs/promises'
import { arch as osArch } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { Readable, Transform, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { createGunzip } from 'node:zlib'

import {
  DownloadChecksumError,
  DownloadSourceError,
  resilientDownload
} from '@aipoch/resilient-download'

import type {
  ClaudeInstallEvent,
  ClaudeInstallFailureReason,
  ClaudeInstallResult
} from '../../shared/settings'
import { netFetchWithManualRedirect } from '../network-fetch'

// App-managed Claude installer. The `@anthropic-ai/claude-code` npm package is a thin wrapper whose
// real payload is a per-platform native binary shipped as an optionalDependency
// (`@anthropic-ai/claude-code-<platform>-<arch>[-musl]`). That native binary runs with no Node.js at
// runtime, so the app can install Claude for a user who has neither Node nor npm: resolve the native
// package for the host, download its tarball from a registry (verifying the registry's sha512), and
// extract the single binary into the app's data dir. Every side-effecting dependency (network, fs
// platform probes) is injectable so the whole flow is unit-tested offline.

const PACKAGE_PREFIX = '@anthropic-ai/claude-code'
// URL-encoded scoped name (`/` -> `%2f`) for registry metadata endpoints.
const ENCODED_WRAPPER = '@anthropic-ai%2fclaude-code'

// Official registry first, China-friendly mirror second. Tried in order; a failure at any step
// (resolve/download/verify) falls through to the next registry.
const DEFAULT_REGISTRIES = ['https://registry.npmjs.org', 'https://registry.npmmirror.com']

// Native binary packages by `${platform}-${arch}[-musl]` key, mirroring the wrapper's own install.cjs.
// Windows binaries carry the `.exe` extension; every other platform is a bare `claude`.
const NATIVE_PLATFORMS: Record<string, { bin: string }> = {
  'darwin-arm64': { bin: 'claude' },
  'darwin-x64': { bin: 'claude' },
  'linux-x64': { bin: 'claude' },
  'linux-arm64': { bin: 'claude' },
  'linux-x64-musl': { bin: 'claude' },
  'linux-arm64-musl': { bin: 'claude' },
  'win32-x64': { bin: 'claude.exe' },
  'win32-arm64': { bin: 'claude.exe' }
}

export type ManagedPlatform = { key: string; pkg: string; binName: string }

// Injectable probes for the two platform ambiguities: musl vs glibc on Linux, and Rosetta-translated
// x64 Node on Apple Silicon (which should still get the arm64 binary — the x64 build needs AVX).
export type ManagedPlatformDeps = {
  platform?: NodeJS.Platform
  arch?: string
  // Returns Node's process report (or null); musl is inferred from a missing glibcVersionRuntime.
  getReport?: () => { header?: { glibcVersionRuntime?: string } } | null
  // True when an x64 process is running under Rosetta 2 on Apple Silicon.
  isRosetta?: () => boolean
}

const toPlatform = (key: string): ManagedPlatform => {
  const info = NATIVE_PLATFORMS[key]

  if (!info) {
    throw new Error(`Unsupported platform for the app-managed Claude install: ${key}`)
  }

  return { key, pkg: `${PACKAGE_PREFIX}-${key}`, binName: info.bin }
}

const detectMusl = (getReport?: ManagedPlatformDeps['getReport']): boolean => {
  const report = getReport
    ? getReport()
    : typeof process.report?.getReport === 'function'
      ? (process.report.getReport() as { header?: { glibcVersionRuntime?: string } })
      : null

  return report != null && report.header?.glibcVersionRuntime === undefined
}

const defaultIsRosetta = (): boolean => {
  try {
    const result = spawnSync('sysctl', ['-n', 'sysctl.proc_translated'], { encoding: 'utf8' })

    return result.stdout?.trim() === '1'
  } catch {
    return false
  }
}

// Resolves the native package descriptor for the host, applying the musl and Rosetta rules.
const getManagedPlatform = (deps: ManagedPlatformDeps = {}): ManagedPlatform => {
  const platform = deps.platform ?? process.platform
  let cpu = deps.arch ?? osArch()

  if (platform === 'linux') {
    return toPlatform(`linux-${cpu}${detectMusl(deps.getReport) ? '-musl' : ''}`)
  }

  if (platform === 'darwin' && cpu === 'x64') {
    const rosetta = deps.isRosetta ? deps.isRosetta() : defaultIsRosetta()
    if (rosetta) cpu = 'arm64'
  }

  return toPlatform(`${platform}-${cpu}`)
}

// Stable on-disk location for the managed binary. Kept version-independent (overwritten on upgrade) so
// detection and PATH augmentation can point at one fixed directory without symlinks (portable to
// Windows). The resolved version is recorded separately in the persisted ClaudeInfo.
const managedClaudeDir = (dataRoot: string): string => join(dataRoot, 'claude-code', 'bin')
const managedClaudeDownloadDir = (dataRoot: string): string =>
  join(dataRoot, 'claude-code-downloads')

// True when `resolvedPath` is the app-managed Claude binary (lives directly in managedClaudeDir).
// Detection probes PATH before the managed dir, so a PATH copy shadows the managed one and this
// returns false for it — only a genuinely app-owned install is treated as managed (and uninstallable).
const isManagedClaudePath = (resolvedPath: string, dataRoot: string): boolean =>
  resolve(dirname(resolvedPath)) === resolve(managedClaudeDir(dataRoot))

const ORPHANED_CLAUDE_RUNTIME_PATTERN =
  /^claude-code\.(?:staging|backup)-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const STAGED_CLAUDE_RUNTIME_PATTERN =
  /^claude-code\.staging-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const RUNTIME_OWNER_MARKER = '.open-science-managed-runtime'
const CLAUDE_RUNTIME_OWNER = 'open-science:claude-code:v1\n'
const NO_FOLLOW_OPEN_FLAG = typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0

const readClaudeRuntimeOwnerMarker = async (
  markerPath: string,
  pathStats: Stats
): Promise<string> => {
  const marker = await open(markerPath, constants.O_RDONLY | NO_FOLLOW_OPEN_FLAG)
  try {
    const markerStats = await marker.stat()
    if (markerStats.dev !== pathStats.dev || markerStats.ino !== pathStats.ino) {
      throw new Error(`Refusing to use a changed ownership marker: ${markerPath}`)
    }
    if (!markerStats.isFile()) {
      throw new Error(`Refusing to use a non-file ownership marker: ${markerPath}`)
    }
    if (markerStats.nlink > 1) {
      throw new Error(`Refusing to use an ownership marker with multiple hard links: ${markerPath}`)
    }
    return await marker.readFile('utf8')
  } finally {
    await marker.close()
  }
}

const ensureClaudeRuntimeOwnerMarker = async (root: string): Promise<void> => {
  const markerPath = join(root, RUNTIME_OWNER_MARKER)
  const markerStats = await lstat(markerPath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })

  if (!markerStats) {
    try {
      await writeFile(markerPath, CLAUDE_RUNTIME_OWNER, { flag: 'wx' })
      return
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        return ensureClaudeRuntimeOwnerMarker(root)
      }
      throw error
    }
  }

  if (markerStats.isSymbolicLink()) {
    throw new Error(`Refusing to use a symbolic-link ownership marker: ${markerPath}`)
  }
  if (!markerStats.isFile()) {
    throw new Error(`Refusing to use a non-file ownership marker: ${markerPath}`)
  }
  if (markerStats.nlink > 1) {
    throw new Error(`Refusing to use an ownership marker with multiple hard links: ${markerPath}`)
  }
  if ((await readClaudeRuntimeOwnerMarker(markerPath, markerStats)) !== CLAUDE_RUNTIME_OWNER) {
    throw new Error(`Refusing to replace an unrecognized ownership marker: ${markerPath}`)
  }
}

const isOwnedClaudeRuntime = async (root: string): Promise<boolean> => {
  const markerPath = join(root, RUNTIME_OWNER_MARKER)
  const markerStats = await lstat(markerPath).catch(() => undefined)
  if (!markerStats?.isFile() || markerStats.nlink > 1) return false
  return (
    (await readClaudeRuntimeOwnerMarker(markerPath, markerStats).catch(() => undefined)) ===
    CLAUDE_RUNTIME_OWNER
  )
}

const findOwnedClaudeRuntimeSiblings = async (
  dataRoot: string,
  pattern: RegExp
): Promise<string[]> => {
  const root = dirname(managedClaudeDir(dataRoot))
  const siblings = await readdir(dirname(root), { withFileTypes: true }).catch(() => [] as Dirent[])
  const candidates = siblings
    .filter((entry) => entry.isDirectory() && pattern.test(entry.name))
    .map((entry) => join(dirname(root), entry.name))
  return (
    await Promise.all(
      candidates.map(async (path) => ((await isOwnedClaudeRuntime(path)) ? path : undefined))
    )
  ).filter((path): path is string => path !== undefined)
}

const removeOwnedClaudeRuntimeSiblings = async (
  dataRoot: string,
  pattern: RegExp
): Promise<void> => {
  const owned = await findOwnedClaudeRuntimeSiblings(dataRoot, pattern)
  await Promise.all(
    owned.map((path) => rm(path, { recursive: true, force: true }).catch(() => undefined))
  )
}

// Removes the app-managed Claude install tree and exact installer-owned staging/backup siblings.
// Resolves (never rejects); a missing dir is a no-op so callers can uninstall idempotently.
const uninstallManagedClaude = async (dataRoot: string): Promise<void> => {
  const root = dirname(managedClaudeDir(dataRoot))
  await removeOwnedClaudeRuntimeSiblings(dataRoot, ORPHANED_CLAUDE_RUNTIME_PATTERN)
  await rm(root, { recursive: true, force: true }).catch(() => undefined)
  await rm(managedClaudeDownloadDir(dataRoot), { recursive: true, force: true }).catch(
    () => undefined
  )
}

// ---- Registry metadata -----------------------------------------------------------------------------

export type FetchJson = (url: string, signal?: AbortSignal) => Promise<unknown>
export type FetchTarball = (
  url: string,
  signal?: AbortSignal
) => Promise<{ stream: NodeJS.ReadableStream; totalBytes?: number }>

export type NativeResolution = {
  version: string
  tarball: string
  integrity: string
  registry: string
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

// Reads the wrapper package's `dist-tags.latest` from a registry.
const fetchLatestVersion = async (
  registry: string,
  fetchJson: FetchJson,
  signal?: AbortSignal
): Promise<string> => {
  const meta = asRecord(await fetchJson(`${registry}/${ENCODED_WRAPPER}`, signal))
  const latest = asRecord(meta['dist-tags']).latest

  if (typeof latest !== 'string' || latest.length === 0) {
    throw new Error('Registry did not report a latest claude-code version')
  }

  return latest
}

// Resolves the native package's tarball URL + sha512 integrity from a single registry. Uses the
// pinned `version` when given, otherwise the wrapper's latest.
const resolveNativePackage = async ({
  registry,
  platform,
  version,
  fetchJson,
  signal
}: {
  registry: string
  platform: ManagedPlatform
  version?: string
  fetchJson: FetchJson
  signal?: AbortSignal
}): Promise<NativeResolution> => {
  const resolvedVersion = version ?? (await fetchLatestVersion(registry, fetchJson, signal))
  const encodedPkg = `${ENCODED_WRAPPER}-${platform.key}`
  const meta = asRecord(await fetchJson(`${registry}/${encodedPkg}/${resolvedVersion}`, signal))
  const dist = asRecord(meta.dist)
  const tarball = dist.tarball
  const integrity = dist.integrity

  if (typeof tarball !== 'string' || typeof integrity !== 'string') {
    throw new Error(`Incomplete registry metadata for ${platform.pkg}@${resolvedVersion}`)
  }

  return { version: resolvedVersion, tarball, integrity, registry }
}

// ---- Download + verify -----------------------------------------------------------------------------

// Streams a tarball to `destPath`, computing its sha512 as it goes and rejecting on an
// integrity mismatch (the file is removed). Emits `downloading` progress ticks, throttled to
// whole-percent steps when the total size is known (indeterminate otherwise).
const downloadAndVerify = async ({
  url,
  integrity,
  destPath,
  installId,
  onEvent,
  onActivity,
  fetchTarball,
  signal
}: {
  url: string
  integrity: string
  destPath: string
  installId: string
  onEvent: (event: ClaudeInstallEvent) => void
  onActivity?: () => void
  fetchTarball: FetchTarball
  signal?: AbortSignal
}): Promise<void> => {
  const { stream, totalBytes } = await fetchTarball(url, signal)
  const hash = createHash('sha512')
  let received = 0
  let lastPercent = 0

  // Kick off the download phase immediately so the bar switches from "resolving" without waiting for
  // the first chunk (matters when the total is unknown and no percent ticks will follow).
  onEvent({ kind: 'progress', installId, phase: 'downloading', receivedBytes: 0, totalBytes })

  const meter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      onActivity?.()
      hash.update(chunk)
      received += chunk.length

      // Determinate: emit only when the whole-percent advances (≤100 ticks). Unknown total stays
      // indeterminate and rides the initial event above (the bar animates on its own).
      if (totalBytes) {
        const percent = Math.floor((received / totalBytes) * 100)
        if (percent > lastPercent) {
          lastPercent = percent
          onEvent({
            kind: 'progress',
            installId,
            phase: 'downloading',
            receivedBytes: received,
            totalBytes
          })
        }
      }

      cb(null, chunk)
    }
  })

  await mkdir(dirname(destPath), { recursive: true })
  await pipeline(stream, meter, createWriteStream(destPath), { signal })

  const digest = `sha512-${hash.digest('base64')}`
  if (digest !== integrity) {
    await rm(destPath, { force: true })
    throw new Error('Downloaded Claude failed its integrity check (sha512 mismatch)')
  }
}

const MANAGED_DOWNLOAD_STALL_TIMEOUT_MS = 60_000
const MANAGED_DOWNLOAD_MAX_RETRIES = 5

const integrityToSha512Hex = (integrity: string): string => {
  const [algorithm, encoded] = integrity.split('-', 2)
  if (algorithm !== 'sha512' || !encoded) {
    throw new Error(`Unsupported registry integrity format: ${integrity}`)
  }
  const digest = Buffer.from(encoded, 'base64')
  if (digest.length !== 64 || digest.toString('base64') !== encoded) {
    throw new Error('Invalid registry sha512 integrity value')
  }
  return digest.toString('hex')
}

// Uses the shared resilient-download helper so an interrupted 297 MB runtime download resumes from
// the retained .part file instead of starting over. npm supplies SHA-512 integrity; the helper
// verifies it before publishing the tarball. The stable destination is keyed by the resolved
// representation, so a later launch with the same version can resume exactly where it stopped.
const downloadWithResume = async ({
  url,
  integrity,
  destPath,
  installId,
  onEvent,
  fetchImpl,
  signal
}: {
  url: string
  integrity: string
  destPath: string
  installId: string
  onEvent: (event: ClaudeInstallEvent) => void
  fetchImpl?: typeof fetch
  signal?: AbortSignal
}): Promise<void> => {
  const expectedSha512 = integrityToSha512Hex(integrity)
  const target = new URL(url)
  if (target.protocol !== 'https:') {
    throw new Error(`Refusing non-HTTPS installer download for ${target.toString()}`)
  }

  let lastPercent = -1
  let lastEventAt = 0
  onEvent({ kind: 'progress', installId, phase: 'downloading', receivedBytes: 0 })
  try {
    await mkdir(dirname(destPath), { recursive: true })
    await resilientDownload(url, destPath, {
      expectedSha512,
      maxRetries: MANAGED_DOWNLOAD_MAX_RETRIES,
      stallTimeoutMs: MANAGED_DOWNLOAD_STALL_TIMEOUT_MS,
      fetchImpl: fetchImpl ?? secureTarballFetch,
      signal,
      onProgress: (progress) => {
        if (progress.phase !== 'downloading') return
        const percent = progress.percent
        if (percent !== undefined) {
          if (percent === lastPercent) return
          lastPercent = percent
        } else {
          // Unknown-size responses still need periodic feedback, but never one IPC event per chunk.
          const now = Date.now()
          if (now - lastEventAt < 500) return
          lastEventAt = now
        }
        onEvent({
          kind: 'progress',
          installId,
          phase: 'downloading',
          receivedBytes: progress.transferred,
          totalBytes: progress.total
        })
      }
    })
  } catch (error) {
    if (error instanceof DownloadChecksumError) {
      throw new Error('Downloaded Claude failed its integrity check (sha512 mismatch)', {
        cause: error
      })
    }
    throw error
  }
}

// ---- Tar extraction (minimal, single entry) --------------------------------------------------------

const TAR_BLOCK = 512

const isZeroBlock = (block: Buffer): boolean => {
  for (const byte of block) if (byte !== 0) return false
  return true
}

const readTarName = (header: Buffer): string => {
  const trim = (buf: Buffer): string => {
    const end = buf.indexOf(0)
    return buf.toString('utf8', 0, end === -1 ? buf.length : end)
  }
  const name = trim(header.subarray(0, 100))
  const prefix = trim(header.subarray(345, 500))

  return prefix ? `${prefix}/${name}` : name
}

const readTarSize = (header: Buffer): number => {
  const raw = header.toString('utf8', 124, 136).replace(/\0/g, '').trim()
  return raw ? parseInt(raw, 8) : 0
}

// Streaming Writable that extracts exactly one entry (`entryName`) from an uncompressed tar stream,
// forwarding its bytes through `onData` (which returns a Promise, giving natural backpressure to the
// destination file). All other entries are skipped. Handles entry/data spanning arbitrary chunk sizes.
class SingleEntrySink extends Writable {
  private leftover: Buffer = Buffer.alloc(0)
  private mode: 'header' | 'body' = 'header'
  private remaining = 0
  private padding = 0
  private capturing = false
  private found = false

  constructor(
    private readonly entryName: string,
    private readonly onData: (chunk: Buffer) => Promise<void>
  ) {
    super()
  }

  isFound(): boolean {
    return this.found
  }

  async _write(
    chunk: Buffer,
    _enc: BufferEncoding,
    cb: (error?: Error | null) => void
  ): Promise<void> {
    try {
      this.leftover = this.leftover.length ? Buffer.concat([this.leftover, chunk]) : chunk
      await this.consume()
      cb()
    } catch (error) {
      cb(error as Error)
    }
  }

  private async consume(): Promise<void> {
    for (;;) {
      if (this.mode === 'header') {
        if (this.leftover.length < TAR_BLOCK) return

        const header = this.leftover.subarray(0, TAR_BLOCK)
        this.leftover = this.leftover.subarray(TAR_BLOCK)

        if (isZeroBlock(header)) continue // end-of-archive marker(s)

        const size = readTarSize(header)
        this.remaining = size
        this.padding = (TAR_BLOCK - (size % TAR_BLOCK)) % TAR_BLOCK
        this.capturing = !this.found && readTarName(header) === this.entryName
        this.mode = 'body'
        continue
      }

      if (this.remaining > 0) {
        if (this.leftover.length === 0) return
        const take = Math.min(this.remaining, this.leftover.length)
        const piece = this.leftover.subarray(0, take)
        this.leftover = this.leftover.subarray(take)
        this.remaining -= take
        if (this.capturing) await this.onData(piece)
        continue
      }

      if (this.padding > 0) {
        if (this.leftover.length === 0) return
        const skip = Math.min(this.padding, this.leftover.length)
        this.leftover = this.leftover.subarray(skip)
        this.padding -= skip
        continue
      }

      if (this.capturing) this.found = true
      this.capturing = false
      this.mode = 'header'
    }
  }
}

// Extracts `entryName` from a gzipped tar at `tgzPath` into `destPath`. Returns whether the entry was
// present; a miss leaves no partial file behind.
const extractFileFromTgz = async ({
  tgzPath,
  entryName,
  destPath,
  signal
}: {
  tgzPath: string
  entryName: string
  destPath: string
  signal?: AbortSignal
}): Promise<boolean> => {
  await mkdir(dirname(destPath), { recursive: true })

  const out = createWriteStream(destPath)
  const write = (chunk: Buffer): Promise<void> =>
    new Promise((resolve, reject) => {
      const onError = (error: Error): void => reject(error)
      out.once('error', onError)
      if (out.write(chunk)) {
        out.removeListener('error', onError)
        resolve()
      } else {
        out.once('drain', () => {
          out.removeListener('error', onError)
          resolve()
        })
      }
    })

  const sink = new SingleEntrySink(entryName, write)
  const outputClosed = new Promise<void>((resolve) => out.once('close', resolve))
  const abortOutput = (): void => {
    out.destroy()
  }
  signal?.addEventListener('abort', abortOutput, { once: true })
  try {
    signal?.throwIfAborted()
    await pipeline(createReadStream(tgzPath), createGunzip(), sink, { signal })
    await new Promise<void>((resolve, reject) =>
      out.end((error?: Error | null) => (error ? reject(error) : resolve()))
    )
  } finally {
    signal?.removeEventListener('abort', abortOutput)
    if (!out.closed) out.destroy()
    await outputClosed
  }

  if (!sink.isFound()) {
    await rm(destPath, { force: true })
    return false
  }

  return true
}

// ---- Orchestration ---------------------------------------------------------------------------------

export type ManagedInstallOutcome = {
  result: ClaudeInstallResult
  resolvedPath?: string
  version?: string
}

export type InstallManagedClaudeOptions = {
  installId: string
  onEvent: (event: ClaudeInstallEvent) => void
  // Root under which the binary is placed (<dataRoot>/claude-code/bin/<binName>). Pass the app's
  // configurable storage root, not a hardcoded userData path.
  dataRoot: string
  registries?: string[]
  version?: string
  platform?: ManagedPlatform
  fetchJson?: FetchJson
  fetchTarball?: FetchTarball
  // Test seam for the resumable path. Production uses the Electron Session-proxy-aware fetch.
  fetchImpl?: typeof fetch
  // Test seam; production measures the data root's filesystem. `undefined` skips the preflight.
  getAvailableBytes?: () => Promise<number | undefined>
  verifyBinary: (binPath: string, signal?: AbortSignal) => Promise<string | undefined>
  signal?: AbortSignal
  renamePath?: typeof rename
  tmpDir?: string
}

const MIN_MANAGED_INSTALL_FREE_BYTES = 1.5 * 1024 * 1024 * 1024

const defaultAvailableBytes = async (dataRoot: string): Promise<number | undefined> => {
  try {
    const stats = await statfs(dataRoot)
    const available = stats.bavail * stats.bsize
    return Number.isFinite(available) ? available : undefined
  } catch {
    // A missing/unreadable root is reported by the staging step. An unavailable capacity probe must
    // never turn a healthy install into a false failure.
    return undefined
  }
}

type ManagedInstallFailure = {
  error: string
  failureReason: ClaudeInstallFailureReason
  retryableNetworkFailure?: boolean
}

// Keeps operational failures actionable in the existing install log instead of adding more startup
// checks. The original message is retained so support reports still include the platform error.
const describeManagedInstallError = (error: unknown): ManagedInstallFailure => {
  const message = error instanceof Error ? error.message : String(error)
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : ''

  if (code === 'ENOSPC' || /no space left on device/i.test(message)) {
    return {
      error: `Insufficient disk space (ENOSPC). Free some space, then install again. ${message}`,
      failureReason: 'disk-space'
    }
  }

  if (
    ['EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ENETUNREACH', 'ENOTFOUND'].includes(code) ||
    error instanceof DownloadSourceError ||
    /request timed out|timed out|network|fetch failed|socket hang up|UND_ERR_(?:CONNECT|HEADERS|BODY|SOCKET)|ERR_(?:CONNECTION|NAME_NOT_RESOLVED|NETWORK|PROXY|TUNNEL|CERT)|net::ERR_|TLS|SSL|certificate/i.test(
      message
    )
  ) {
    return {
      error: `Network error (${code || 'download'}). Check the network, proxy, VPN, or firewall, then install again. ${message}`,
      failureReason: 'network',
      retryableNetworkFailure: true
    }
  }

  const httpStatus = /\bHTTP\s+(\d{3})\b/i.exec(message)?.[1]
  if (httpStatus) {
    const status = Number(httpStatus)
    if (status >= 400) {
      return {
        error: `Network error (HTTP ${status}). Check the network, proxy, VPN, or firewall, then install again. ${message}`,
        failureReason: 'network',
        retryableNetworkFailure: status === 408 || status === 425 || status === 429 || status >= 500
      }
    }
  }

  if (/integrity|sha512|checksum/i.test(message)) {
    return { error: message, failureReason: 'integrity' }
  }

  if (/unsupported platform/i.test(message)) {
    return { error: message, failureReason: 'unsupported-platform' }
  }

  return { error: message, failureReason: 'unknown' }
}

const replaceManagedClaudeRoot = async (
  stagedRoot: string,
  root: string,
  renamePath: typeof rename
): Promise<void> => {
  const backup = `${root}.backup-${randomUUID()}`
  let backedUp = false
  const retryableDirectorySwapCodes = new Set(['EACCES', 'EBUSY', 'EPERM', 'EXDEV'])
  const replaceRetryDelaysMs = [100, 250, 500, 1000, 2000, 4000] as const

  const errorCode = (error: unknown): string | undefined =>
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : undefined

  const renameWithRetry = async (source: string, destination: string): Promise<void> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await renamePath(source, destination)
        return
      } catch (error) {
        const retryDelay = replaceRetryDelaysMs[attempt]
        if (!retryableDirectorySwapCodes.has(errorCode(error) ?? '') || retryDelay === undefined) {
          throw error
        }
        await new Promise<void>((resolve) => setTimeout(resolve, retryDelay))
      }
    }
  }

  // Security products can lock a native executable or directory while scanning it. Reads remain
  // available, so a recursive copy is a safe publication path when Windows refuses a whole-tree
  // rename even after bounded retries.
  const moveDirectory = async (source: string, destination: string): Promise<void> => {
    try {
      await renameWithRetry(source, destination)
      return
    } catch (error) {
      if (!retryableDirectorySwapCodes.has(errorCode(error) ?? '')) throw error
    }

    try {
      await cp(source, destination, { recursive: true, force: false, errorOnExist: true })
    } catch (error) {
      await rm(destination, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(
        () => undefined
      )
      throw error
    }
    await rm(source, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(
      () => undefined
    )
  }

  const rejectSymbolicLink = async (path: string, label: string): Promise<void> => {
    const stats = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (stats?.isSymbolicLink()) {
      throw new Error(`Refusing to replace ${label} because it is a symbolic link: ${path}`)
    }
  }

  await rejectSymbolicLink(root, 'the managed Claude runtime root')
  await ensureClaudeRuntimeOwnerMarker(root).catch((error) => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  })

  try {
    await moveDirectory(root, backup)
    backedUp = true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  try {
    await moveDirectory(stagedRoot, root)
  } catch (swapError) {
    if (backedUp) {
      try {
        await moveDirectory(backup, root)
        backedUp = false
      } catch (restoreError) {
        const swapMessage = swapError instanceof Error ? swapError.message : String(swapError)
        const restoreMessage =
          restoreError instanceof Error ? restoreError.message : String(restoreError)
        throw new Error(
          `Claude runtime swap failed: ${swapMessage}. The previous runtime remains at ${backup} because restore failed: ${restoreMessage}.`
        )
      }
    }
    throw swapError
  }

  if (backedUp) {
    await rm(backup, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(
      () => undefined
    )
  }
}

// Downloads + installs the managed Claude binary, trying each registry in order. Streams progress via
// `onEvent` and resolves (never rejects) with a structured outcome the service can persist.
const installManagedClaude = async ({
  installId,
  onEvent,
  dataRoot,
  registries = DEFAULT_REGISTRIES,
  version,
  platform = getManagedPlatform(),
  fetchJson = defaultFetchJson,
  fetchTarball,
  fetchImpl,
  getAvailableBytes,
  verifyBinary,
  signal,
  renamePath = rename,
  tmpDir
}: InstallManagedClaudeOptions): Promise<ManagedInstallOutcome> => {
  const root = dirname(managedClaudeDir(dataRoot))
  const destPath = join(root, 'bin', platform.binName)
  const scratch = `${root}.staging-${randomUUID()}`
  const stagedRoot = join(scratch, 'runtime')
  const stagedPath = join(stagedRoot, 'bin', platform.binName)
  const downloadDir = tmpDir ?? managedClaudeDownloadDir(dataRoot)
  let lastError: ManagedInstallFailure = {
    error: 'no registries configured',
    failureReason: 'unknown'
  }
  const failureResult = (failure: ManagedInstallFailure): ManagedInstallOutcome => ({
    result: {
      installId,
      ok: false,
      error: failure.error,
      failureReason: failure.failureReason,
      ...(failure.retryableNetworkFailure ? { retryableNetworkFailure: true } : {})
    }
  })

  await removeOwnedClaudeRuntimeSiblings(dataRoot, STAGED_CLAUDE_RUNTIME_PATTERN)

  const availableBytes = getAvailableBytes
    ? await getAvailableBytes().catch(() => undefined)
    : await defaultAvailableBytes(dataRoot)
  if (availableBytes !== undefined && availableBytes < MIN_MANAGED_INSTALL_FREE_BYTES) {
    lastError = {
      error: `Insufficient disk space: ${Math.floor(availableBytes / 1024 / 1024)} MB available, about 1.5 GB required. Free some space, then install again.`,
      failureReason: 'disk-space'
    }
    onEvent({
      kind: 'log',
      installId,
      stream: 'system',
      chunk: `${lastError.error}\n`
    })
    return failureResult(lastError)
  }

  try {
    await mkdir(scratch, { recursive: true })
    await ensureClaudeRuntimeOwnerMarker(scratch)
  } catch (error) {
    lastError = describeManagedInstallError(error)
    onEvent({
      kind: 'log',
      installId,
      stream: 'system',
      chunk: `Failed to prepare the Claude staging directory: ${lastError.error}\n`
    })
    await rm(scratch, { recursive: true, force: true }).catch(() => undefined)
    return failureResult(lastError)
  }
  try {
    for (const registry of registries) {
      let tgzPath: string | undefined
      let reachedPublication = false

      try {
        await rm(stagedRoot, { recursive: true, force: true })
        onEvent({ kind: 'progress', installId, phase: 'resolving' })
        onEvent({
          kind: 'log',
          installId,
          stream: 'system',
          chunk: `Resolving Claude from ${registry} …\n`
        })
        const resolution = await resolveNativePackage({
          registry,
          platform,
          version,
          fetchJson,
          signal
        })

        // Bind the retained partial to this exact representation. A new version, platform, or
        // registry tarball gets a separate file, so a resume can never splice two builds together.
        const cacheKey = createHash('sha256')
          .update(
            `${platform.key}\n${resolution.version}\n${resolution.tarball}\n${resolution.integrity}`
          )
          .digest('hex')
          .slice(0, 24)
        tgzPath = join(downloadDir, `claude-${platform.key}-${resolution.version}-${cacheKey}.tgz`)

        if (fetchTarball) {
          // Legacy/test seam retained for callers that provide an in-memory stream.
          await downloadAndVerify({
            url: resolution.tarball,
            integrity: resolution.integrity,
            destPath: tgzPath,
            installId,
            onEvent,
            fetchTarball,
            signal
          })
        } else {
          await downloadWithResume({
            url: resolution.tarball,
            integrity: resolution.integrity,
            destPath: tgzPath,
            installId,
            onEvent,
            ...(fetchImpl ? { fetchImpl } : {}),
            signal
          })
        }

        onEvent({ kind: 'progress', installId, phase: 'extracting' })
        const found = await extractFileFromTgz({
          tgzPath,
          entryName: `package/${platform.binName}`,
          destPath: stagedPath,
          signal
        })

        if (!found) throw new Error(`Native package did not contain ${platform.binName}`)
        if (process.platform !== 'win32') await chmod(stagedPath, 0o755)
        const installedVersion = await verifyBinary(stagedPath, signal)
        if (!installedVersion) {
          throw new Error(
            'The installed Claude runtime could not report its version. It may be incompatible or incomplete. Delete it and install again.'
          )
        }
        await ensureClaudeRuntimeOwnerMarker(stagedRoot)
        signal?.throwIfAborted()

        reachedPublication = true
        await replaceManagedClaudeRoot(stagedRoot, root, renamePath)

        onEvent({
          kind: 'log',
          installId,
          stream: 'system',
          chunk: `Installed Claude ${resolution.version}.\n`
        })

        return {
          result: { installId, ok: true },
          resolvedPath: destPath,
          version: resolution.version
        }
      } catch (error) {
        lastError = describeManagedInstallError(error)
        onEvent({
          kind: 'log',
          installId,
          stream: 'system',
          chunk: `${registry} failed: ${lastError.error}\n`
        })
        if (signal?.aborted) return failureResult(lastError)
        if (reachedPublication) return failureResult(lastError)
        if (lastError.failureReason === 'disk-space') return failureResult(lastError)
      } finally {
        if (tgzPath) await rm(tgzPath, { force: true }).catch(() => undefined)
      }
    }

    onEvent({
      kind: 'log',
      installId,
      stream: 'system',
      chunk:
        'Automatic setup stopped. Correct the error above and install again. No candidate runtime was published.\n'
    })

    return failureResult(lastError)
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch(() => undefined)
  }
}

// ---- Default Electron transport (Session-proxy-aware) ---------------------------------------------

// China-route registries can pause for longer than 20 s while a CDN connection is being established.
// Sixty seconds still bounds a genuinely dead route while avoiding a restart of a large download.
const DOWNLOAD_INACTIVITY_TIMEOUT_MS = 60_000
const MAX_HTTPS_REDIRECTS = 5
const REDIRECT_STATUSES = new Set([300, 301, 302, 303, 307, 308])

const fetchSuccessfulResponse = async (url: string, init?: RequestInit): Promise<Response> => {
  let target = new URL(url)
  if (target.protocol !== 'https:') {
    throw new Error(`Refusing non-HTTPS installer request for ${target.toString()}`)
  }

  for (let redirects = 0; ; redirects += 1) {
    const response = await netFetchWithManualRedirect(target.toString(), {
      ...init,
      redirect: 'manual'
    })
    if (!REDIRECT_STATUSES.has(response.status)) {
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${target.toString()}`)
      return response
    }

    const location = response.headers.get('location')
    if (!location) {
      await response.body?.cancel()
      throw new Error(
        `HTTP ${response.status} without a redirect location for ${target.toString()}`
      )
    }
    if (redirects >= MAX_HTTPS_REDIRECTS) {
      await response.body?.cancel()
      throw new Error(`Too many redirects for ${url}`)
    }

    const next = new URL(location, target)
    if (next.protocol !== 'https:') {
      await response.body?.cancel()
      throw new Error(
        `Refusing installer redirect from ${target.toString()} to non-HTTPS ${next.toString()}`
      )
    }

    await response.body?.cancel()
    target = next
  }
}

// Resilient-download owns Range/retry/resume; this adapter keeps the transport policy that the old
// streaming downloader enforced: HTTPS on every hop and a bounded wait for response headers. The
// header timer is cleared once the response exists so a long body is governed by the downloader's
// stall detector, not by a total-transfer deadline.
const secureTarballFetch: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : input.toString()
  const controller = new AbortController()
  const abortFromCaller = (): void => controller.abort(init?.signal?.reason)
  if (init?.signal?.aborted) abortFromCaller()
  else init?.signal?.addEventListener('abort', abortFromCaller, { once: true })
  const headerTimer = setTimeout(
    () => controller.abort(new Error(`Request timed out for ${url}`)),
    DOWNLOAD_INACTIVITY_TIMEOUT_MS
  )
  try {
    return await fetchSuccessfulResponse(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(headerTimer)
  }
}

const withInactivityTimeout = (
  source: Readable,
  { url, abort }: { url: string; abort: (reason?: unknown) => void }
): Readable => {
  let timer: NodeJS.Timeout | undefined

  const clear = (): void => {
    if (timer) clearTimeout(timer)
    timer = undefined
  }
  function reset(): void {
    clear()
    timer = setTimeout(
      () => output.destroy(new Error(`Request timed out for ${url}`)),
      DOWNLOAD_INACTIVITY_TIMEOUT_MS
    )
  }

  const output = new Transform({
    transform(chunk, _encoding, callback) {
      reset()
      callback(null, chunk)
    }
  })

  const forwardSourceError = (error: Error): void => {
    output.destroy(error)
  }
  source.on('error', forwardSourceError)
  output.once('finish', clear)
  output.once('close', () => {
    clear()
    source.off('error', forwardSourceError)
    if (!source.destroyed) {
      abort()
      source.destroy()
    }
  })

  reset()
  source.pipe(output)
  return output
}

const defaultFetchJson: FetchJson = async (url, signal) => {
  const timeout = AbortSignal.timeout(20_000)
  const response = await fetchSuccessfulResponse(url, {
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout
  })
  return (await response.json()) as unknown
}

const defaultFetchTarball: FetchTarball = async (url, signal) => {
  const controller = new AbortController()
  const timeoutError = new Error(`Request timed out for ${url}`)
  let headerTimedOut = false
  const headerTimer = setTimeout(() => {
    headerTimedOut = true
    controller.abort(timeoutError)
  }, DOWNLOAD_INACTIVITY_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetchSuccessfulResponse(url, {
      signal: signal ? AbortSignal.any([controller.signal, signal]) : controller.signal
    })
  } catch (error) {
    if (headerTimedOut) throw timeoutError
    throw error
  } finally {
    clearTimeout(headerTimer)
  }

  if (!response.body) throw new Error(`Empty response body for ${url}`)

  const contentLength = response.headers.get('content-length')
  const length = contentLength === null ? undefined : Number(contentLength)
  const source = Readable.fromWeb(response.body as unknown as NodeReadableStream<Uint8Array>)
  const stream = withInactivityTimeout(source, {
    url,
    abort: (reason) => controller.abort(reason)
  })

  return {
    stream,
    totalBytes: length !== undefined && Number.isFinite(length) ? length : undefined
  }
}

export {
  DEFAULT_REGISTRIES,
  defaultFetchJson,
  defaultFetchTarball,
  downloadAndVerify,
  downloadWithResume,
  extractFileFromTgz,
  getManagedPlatform,
  installManagedClaude,
  isManagedClaudePath,
  managedClaudeDir,
  resolveNativePackage,
  uninstallManagedClaude
}

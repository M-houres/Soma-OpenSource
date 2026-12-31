import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep, win32 } from 'node:path'

import { resilientDownload } from '@aipoch/resilient-download'
import { isInternetAddress } from '@aipoch/notebook-network-sandbox'
import type { DownloadNotebookFileRequest, DownloadNotebookFileResult } from '../../shared/notebook'
import type { RequestNotebookNetworkAccessResult } from '../../shared/notebook'
import { validateCustomAllowedDomain } from '../../shared/notebook-network'
import { netFetchWithManualRedirect } from '../network-fetch'

export type NotebookFileDownloadErrorCode =
  | 'INVALID_URL'
  | 'BLOCKED_DESTINATION'
  | 'INVALID_DESTINATION'
  | 'DESTINATION_EXISTS'
  | 'NETWORK_ACCESS_DENIED'

export class NotebookFileDownloadError extends Error {
  readonly name = 'NotebookFileDownloadError'

  constructor(
    readonly code: NotebookFileDownloadErrorCode,
    message: string
  ) {
    super(`${code}: ${message}`)
  }
}

type ResolvedDestination = Readonly<{
  destination: string
  absolutePath: string
  segments: readonly string[]
}>

type DestinationIdentity = Readonly<{
  dev: bigint
  ino: bigint
}>

type PreparedDestination = ResolvedDestination &
  Readonly<{
    canonicalRoot: string
    canonicalParent: string
    parentIdentity: DestinationIdentity
  }>

type DownloadFetchState = Readonly<{
  fetch: typeof fetch
  finalUrl: () => string | undefined
}>

export type HostnameResolver = (hostname: string) => Promise<readonly string[]>

type DownloadFetchOptions = Readonly<{
  authorize?: (url: URL) => Promise<RequestNotebookNetworkAccessResult>
  resolveHostname?: HostnameResolver
}>

export type DownloadNotebookFileOptions = Readonly<{
  dataRoot: string
  request: DownloadNotebookFileRequest
  authorize: (url: URL) => Promise<RequestNotebookNetworkAccessResult>
  signal?: AbortSignal
  download?: typeof resilientDownload
  fetchImpl?: typeof fetch
  resolveHostname?: HostnameResolver
}>

const ALLOWED_NETWORK_STATUSES = new Set<RequestNotebookNetworkAccessResult['status']>([
  'alreadyAllowed',
  'allowedOnce',
  'alwaysAllowed'
])
const assertNetworkAccess = (authorization: RequestNotebookNetworkAccessResult): void => {
  if (ALLOWED_NETWORK_STATUSES.has(authorization.status)) return
  throw new NotebookFileDownloadError(
    'NETWORK_ACCESS_DENIED',
    authorization.message ??
      `Notebook network access for ${authorization.hostname} is ${authorization.status}; do not bypass the decision with Shell or code.`
  )
}
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const MAX_REDIRECTS = 10
const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

const resolvePublicHostname: HostnameResolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map(({ address }) => address)

const assertPublicDownloadDestination = async (
  url: URL,
  resolveHostname: HostnameResolver
): Promise<void> => {
  const addresses = await resolveHostname(url.hostname).catch(() => [])
  if (addresses.length === 0) {
    throw new NotebookFileDownloadError(
      'BLOCKED_DESTINATION',
      'The download host did not resolve to a public address.'
    )
  }
  if (addresses.some((address) => !isInternetAddress(address))) {
    throw new NotebookFileDownloadError(
      'BLOCKED_DESTINATION',
      'The download host resolves to a private, local, or otherwise non-public address.'
    )
  }
}

const assertPublicDownloadUrl = (value: string | URL): URL => {
  let url: URL
  try {
    url = value instanceof URL ? new URL(value) : new URL(value)
  } catch {
    throw new NotebookFileDownloadError('INVALID_URL', 'The download URL is not valid.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new NotebookFileDownloadError(
      'INVALID_URL',
      'Only http and https download URLs are supported.'
    )
  }
  if (url.username || url.password) {
    throw new NotebookFileDownloadError(
      'INVALID_URL',
      'Credentials embedded in a download URL are not accepted. Use an authenticated public API instead.'
    )
  }
  const hostname = validateCustomAllowedDomain(url.hostname)
  if (!hostname.ok) {
    throw new NotebookFileDownloadError(
      'BLOCKED_DESTINATION',
      'The download host must be a public DNS name; localhost, IP literals, single-label names, and private destinations are not accepted.'
    )
  }
  const defaultPort = url.protocol === 'https:' ? '443' : '80'
  if (url.port && url.port !== defaultPort) {
    throw new NotebookFileDownloadError(
      'INVALID_URL',
      `The download URL uses port ${url.port}; only the protocol default port is accepted.`
    )
  }
  url.hash = ''
  return url
}

const resolveDestination = (dataRoot: string, value: string): ResolvedDestination => {
  const portable = value.trim().replaceAll('\\', '/')
  if (
    !portable ||
    portable.length > 1_024 ||
    [...portable].some((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint < 0x20 || codePoint === 0x7f
    }) ||
    portable.startsWith('/') ||
    /^[A-Za-z]:/.test(portable)
  ) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'destination must be a plain relative path inside the Notebook data directory.'
    )
  }
  const segments = portable.split('/')
  if (
    segments.some(
      (segment) =>
        !segment ||
        segment === '.' ||
        segment === '..' ||
        segment.length > 255 ||
        WINDOWS_RESERVED_NAME.test(segment)
    )
  ) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'destination cannot contain empty, dot, parent, overlong, or reserved path segments.'
    )
  }
  const root = resolve(dataRoot)
  const absolutePath = join(root, ...segments)
  const fromRoot = relative(root, absolutePath)
  if (
    !fromRoot ||
    fromRoot === '..' ||
    fromRoot.startsWith(`..${sep}`) ||
    isAbsolute(fromRoot) ||
    win32.isAbsolute(fromRoot)
  ) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'destination resolves outside the Notebook data directory.'
    )
  }
  return {
    destination: segments.join('/'),
    absolutePath,
    segments
  }
}

const isInside = (root: string, candidate: string): boolean => {
  const fromRoot = relative(root, candidate)
  return (
    fromRoot === '' ||
    (fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot))
  )
}

const assertExistingParentsInside = async (
  canonicalRoot: string,
  segments: readonly string[]
): Promise<void> => {
  let current = canonicalRoot
  for (const segment of segments.slice(0, -1)) {
    const candidate = join(current, segment)
    let info
    try {
      info = await lstat(candidate)
    } catch (error) {
      if (isMissing(error)) return
      throw error
    }
    if (info.isSymbolicLink()) {
      const target = await realpath(candidate)
      if (!isInside(canonicalRoot, target)) {
        throw new NotebookFileDownloadError(
          'INVALID_DESTINATION',
          'destination follows a symbolic link outside the Notebook data directory.'
        )
      }
      current = target
      continue
    }
    if (!info.isDirectory()) {
      throw new NotebookFileDownloadError(
        'INVALID_DESTINATION',
        'A parent of destination is not a directory.'
      )
    }
    current = candidate
  }
}

const assertSafeSidecar = async (path: string): Promise<void> => {
  let info
  try {
    info = await lstat(path)
  } catch (error) {
    if (isMissing(error)) return
    throw error
  }
  if (info.isSymbolicLink() || !info.isFile()) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'A download sidecar is not a regular file; remove the unsafe entry before retrying.'
    )
  }
}

const prepareDestination = async (target: ResolvedDestination): Promise<PreparedDestination> => {
  const root = resolve(target.absolutePath, ...target.segments.map(() => '..'))
  await mkdir(root, { recursive: true })
  const canonicalRoot = await realpath(root)
  await assertExistingParentsInside(canonicalRoot, target.segments)

  const parent = join(canonicalRoot, ...target.segments.slice(0, -1))
  await mkdir(parent, { recursive: true })
  const canonicalParent = await realpath(parent)
  if (!isInside(canonicalRoot, canonicalParent)) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'destination resolves outside the Notebook data directory.'
    )
  }

  const parentInfo = await stat(canonicalParent, { bigint: true })
  if (!parentInfo.isDirectory()) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'The destination parent is not a directory.'
    )
  }
  const filename = target.segments[target.segments.length - 1]!
  const absolutePath = join(canonicalParent, filename)

  try {
    await lstat(absolutePath)
    throw new NotebookFileDownloadError(
      'DESTINATION_EXISTS',
      'destination already exists; choose a new path instead of overwriting saved data.'
    )
  } catch (error) {
    if (!isMissing(error)) throw error
  }
  await assertSafeSidecar(`${absolutePath}.part`)
  await assertSafeSidecar(`${absolutePath}.part.meta`)
  return {
    ...target,
    absolutePath,
    canonicalRoot,
    canonicalParent,
    parentIdentity: { dev: parentInfo.dev, ino: parentInfo.ino }
  }
}

const assertDestinationParentStable = async (target: PreparedDestination): Promise<void> => {
  const info = await stat(target.canonicalParent, { bigint: true }).catch(() => undefined)
  if (
    !info?.isDirectory() ||
    info.dev !== target.parentIdentity.dev ||
    info.ino !== target.parentIdentity.ino
  ) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'The destination parent changed during the download; refusing to trust the published file.'
    )
  }
  const canonicalParent = await realpath(target.canonicalParent).catch(() => undefined)
  if (
    canonicalParent !== target.canonicalParent ||
    !isInside(target.canonicalRoot, canonicalParent)
  ) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'The destination parent now resolves outside the Notebook data directory.'
    )
  }
}

const assertPublishedDestinationStable = async (target: PreparedDestination): Promise<void> => {
  await assertDestinationParentStable(target)
  const info = await lstat(target.absolutePath).catch(() => undefined)
  if (!info?.isFile()) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'The published download is not a regular file.'
    )
  }
  const canonicalFile = await realpath(target.absolutePath)
  if (!isInside(target.canonicalParent, canonicalFile)) {
    throw new NotebookFileDownloadError(
      'INVALID_DESTINATION',
      'The published download resolves outside its checked parent directory.'
    )
  }
}

// One host process may serve several concurrent tool calls for the same session. They must not
// append to the same .part file or race the no-clobber publication step. Queue identical targets and
// let the second call observe the first call's completed result instead of corrupting its staging.
const destinationLocks = new Map<string, Promise<void>>()
const destinationLockKey = (path: string): string =>
  process.platform === 'win32' || process.platform === 'darwin' ? path.toLowerCase() : path
const withDestinationLock = async <T>(key: string, run: () => Promise<T>): Promise<T> => {
  const previous = destinationLocks.get(key)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const tail = previous ? previous.then(() => gate) : gate
  destinationLocks.set(key, tail)
  if (previous) await previous
  try {
    return await run()
  } finally {
    release()
    if (destinationLocks.get(key) === tail) destinationLocks.delete(key)
  }
}

const createValidatedDownloadFetch = (
  fetchImpl: typeof fetch,
  initialUrl: URL,
  options: DownloadFetchOptions = {}
): DownloadFetchState => {
  let currentFinalUrl: string | undefined
  const validatedFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const initial =
      typeof input === 'string' || input instanceof URL
        ? input.toString()
        : input instanceof Request
          ? input.url
          : String(input)
    let current = assertPublicDownloadUrl(initial)
    if (current.href !== initialUrl.href) {
      throw new NotebookFileDownloadError(
        'INVALID_URL',
        'The download transport changed the requested URL unexpectedly.'
      )
    }
    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
      if (options.resolveHostname) {
        await assertPublicDownloadDestination(current, options.resolveHostname)
      }
      if (options.authorize) assertNetworkAccess(await options.authorize(current))
      const response = await fetchImpl(current, { ...init, redirect: 'manual' })
      if (!REDIRECT_STATUSES.has(response.status)) {
        currentFinalUrl = current.toString()
        return response
      }
      const location = response.headers.get('location')
      await response.body?.cancel().catch(() => undefined)
      if (!location) {
        throw new NotebookFileDownloadError(
          'INVALID_URL',
          'The download server returned a redirect without a location.'
        )
      }
      current = assertPublicDownloadUrl(new URL(location, current))
    }
    throw new NotebookFileDownloadError('INVALID_URL', 'The download redirect limit was exceeded.')
  }) as typeof fetch
  return { fetch: validatedFetch, finalUrl: () => currentFinalUrl }
}

const sha256File = async (path: string, signal?: AbortSignal): Promise<string> => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) {
    signal?.throwIfAborted()
    hash.update(chunk as Buffer)
  }
  return hash.digest('hex')
}

export const downloadNotebookFile = async (
  options: DownloadNotebookFileOptions
): Promise<DownloadNotebookFileResult> => {
  options.signal?.throwIfAborted()
  const url = assertPublicDownloadUrl(options.request.url)
  const target = resolveDestination(options.dataRoot, options.request.destination)
  const resolveHostname = options.resolveHostname ?? resolvePublicHostname
  const approvals = new Map<string, RequestNotebookNetworkAccessResult>()
  const authorizeUrl = async (candidate: URL): Promise<RequestNotebookNetworkAccessResult> => {
    await assertPublicDownloadDestination(candidate, resolveHostname)
    const approved = approvals.get(candidate.hostname)
    if (approved) return approved
    const decision = await options.authorize(candidate)
    assertNetworkAccess(decision)
    approvals.set(candidate.hostname, decision)
    return decision
  }
  const authorization = await authorizeUrl(url)

  const safeFetch = createValidatedDownloadFetch(
    options.fetchImpl ?? netFetchWithManualRedirect,
    url,
    { authorize: authorizeUrl, resolveHostname }
  )
  return withDestinationLock(destinationLockKey(target.absolutePath), async () => {
    const prepared = await prepareDestination(target)
    await assertDestinationParentStable(prepared)
    let attempts = 0
    let resumed = false
    try {
      await (options.download ?? resilientDownload)(url.toString(), prepared.absolutePath, {
        replaceExisting: false,
        ...(options.request.expectedSha256
          ? { expectedSha256: options.request.expectedSha256.toLowerCase() }
          : {}),
        ...(options.request.expectedSize === undefined
          ? {}
          : { expectedSize: options.request.expectedSize }),
        ...(options.request.maxRetries === undefined
          ? {}
          : { maxRetries: options.request.maxRetries }),
        stallTimeoutMs: options.request.stallTimeoutMs ?? 60_000,
        ...(options.signal ? { signal: options.signal } : {}),
        fetchImpl: safeFetch.fetch,
        onProgress: (progress) => {
          attempts = Math.max(attempts, progress.attempt + 1)
          if (progress.attempt === 0 && progress.transferred > 0) resumed = true
        }
      })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new NotebookFileDownloadError(
          'DESTINATION_EXISTS',
          'destination was created by another writer; choose a new path instead of overwriting saved data.'
        )
      }
      throw error
    }

    options.signal?.throwIfAborted()
    await assertPublishedDestinationStable(prepared)
    const file = await stat(prepared.absolutePath)
    const sha256 = await sha256File(prepared.absolutePath, options.signal)
    return {
      destination: prepared.destination,
      absolutePath: prepared.absolutePath,
      finalUrl: safeFetch.finalUrl() ?? url.toString(),
      bytes: file.size,
      sha256,
      attempts: Math.max(1, attempts),
      resumed,
      networkAccess: authorization.status
    }
  })
}

export {
  assertPublicDownloadUrl,
  createValidatedDownloadFetch,
  prepareDestination,
  resolveDestination
}

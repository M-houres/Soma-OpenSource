import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const argument = (name) => {
  const prefix = `--${name}=`
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length)
}

const baseUrl = argument('base-url')?.replace(/\/+$/u, '')
const contentDirectory = argument('content-dir')
const compareDirectory = argument('compare-dir')
const jsonOutput = argument('json-output')
const concurrency = Number(argument('concurrency') ?? '6')
// Compatibility aliases are intentionally served by Nginx as permanent redirects. Keep this list
// explicit so any other redirect or stale page still fails byte-for-byte verification.
const expectedRedirects = new Map([['connectors.html', '/databases.html']])
const expectedRedirect = (path) =>
  expectedRedirects.get(path) ??
  (/^skill-[A-Za-z0-9._-]+\.html$/u.test(path) ? '/skills.html' : null)
if (!baseUrl || !contentDirectory) {
  throw new Error(
    'usage: verify-soma-website-delivery.mjs --base-url=<url> --content-dir=<dir> [--compare-dir=<dir>] [--json-output=<path>]'
  )
}
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
  throw new Error('concurrency must be an integer from 1 to 16')
}

const hash = (value) => createHash('sha256').update(value).digest('hex')
const manifest = readFileSync(join(contentDirectory, 'SHA256SUMS.txt'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => {
    const match = /^([0-9a-f]{64}) {2}(.+)$/u.exec(line)
    if (!match) throw new Error(`invalid SHA256SUMS line: ${line}`)
    return { sha256: match[1], path: match[2] }
  })

const changed = compareDirectory
  ? manifest.filter((entry) => {
      try {
        return hash(readFileSync(join(compareDirectory, entry.path))) !== entry.sha256
      } catch {
        return true
      }
    })
  : manifest

const results = []
const failures = []
let cursor = 0

const fetchEntry = async (entry) => {
  const url = `${baseUrl}/${entry.path}`
  let lastError = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const startedAt = performance.now()
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        redirect: 'manual',
        headers: { 'accept-encoding': 'gzip' },
        signal: AbortSignal.timeout(45_000)
      })
      const expectedRedirectTarget = expectedRedirect(entry.path)
      if (expectedRedirectTarget) {
        const location = response.headers.get('location')
        const redirectPath = location ? new URL(location, baseUrl).pathname : null
        const result = {
          path: entry.path,
          url,
          status: response.status,
          location,
          redirectPath,
          expectedStatus: 301,
          expectedRedirect: expectedRedirectTarget,
          elapsedMs: Math.round(performance.now() - startedAt),
          attempt
        }
        results.push(result)
        if (response.status !== 301 || redirectPath !== expectedRedirectTarget) {
          failures.push(
            `${entry.path}: expected HTTP 301 to ${expectedRedirectTarget}, received ${response.status} ${redirectPath ?? 'without Location'}`
          )
        }
        return
      }
      const rawBytes = Buffer.from(await response.arrayBuffer())
      // undici transparently decodes when it sees content-encoding, so only inflate when the
      // payload really is compressed (check the gzip magic bytes rather than trusting the header).
      const isGzipPayload =
        !entry.path.endsWith('.tar.gz') &&
        rawBytes.length > 2 &&
        rawBytes[0] === 0x1f &&
        rawBytes[1] === 0x8b
      const bytes = isGzipPayload ? gunzipSync(rawBytes) : rawBytes
      const actualSha256 = hash(bytes)
      const result = {
        path: entry.path,
        url,
        status: response.status,
        contentType: response.headers.get('content-type'),
        bytes: bytes.length,
        expectedSha256: entry.sha256,
        actualSha256,
        elapsedMs: Math.round(performance.now() - startedAt),
        attempt
      }
      results.push(result)
      if (response.status !== 200) failures.push(`${entry.path}: HTTP ${response.status}`)
      if (actualSha256 !== entry.sha256) failures.push(`${entry.path}: SHA-256 mismatch`)
      return
    } catch (error) {
      lastError = error
      if (attempt === 1) await new Promise((resolveDelay) => setTimeout(resolveDelay, 1_000))
    }
  }
  failures.push(
    `${entry.path}: ${lastError instanceof Error ? lastError.message : String(lastError)}`
  )
}

const worker = async () => {
  while (true) {
    const index = cursor
    cursor += 1
    if (index >= changed.length) return
    await fetchEntry(changed[index])
  }
}

const startedAt = new Date().toISOString()
await Promise.all(Array.from({ length: Math.min(concurrency, changed.length) }, worker))
const elapsedMs = results.reduce((maximum, result) => Math.max(maximum, result.elapsedMs), 0)
const ordered = results.sort((left, right) => left.path.localeCompare(right.path))

// Advisory probe: browsers, curl and every mainstream client ask for gzip, so the blocking
// comparison above negotiates gzip like a real visitor. Edge caches may still hold an older
// copy for the rarely requested `identity` variant; report that separately instead of failing.
const identityWarnings = []
const identityTargets = ordered.filter((entry) => entry.status === 200)
let identityCursor = 0
const identityWorker = async () => {
  while (true) {
    const index = identityCursor
    identityCursor += 1
    if (index >= identityTargets.length) return
    const entry = identityTargets[index]
    try {
      const response = await fetch(`${baseUrl}/${entry.path}`, {
        cache: 'no-store',
        redirect: 'manual',
        headers: { 'accept-encoding': 'identity' },
        signal: AbortSignal.timeout(30_000)
      })
      if (response.status !== 200) continue
      const bytes = Buffer.from(await response.arrayBuffer())
      if (hash(bytes) !== entry.expectedSha256) {
        identityWarnings.push(
          `${entry.path}: identity-encoded edge copy differs from the packaged file`
        )
      }
    } catch {
      // The probe is advisory; a timeout here must not fail an otherwise verified delivery.
    }
  }
}
await Promise.all(Array.from({ length: Math.min(8, identityTargets.length) }, identityWorker))
const report = {
  schema: 'soma-website-delivery-verification/v1',
  startedAt,
  finishedAt: new Date().toISOString(),
  baseUrl,
  manifestEntries: manifest.length,
  comparedEntries: changed.length,
  verified: ordered.filter(
    (result) =>
      (result.status === 200 && result.actualSha256 === result.expectedSha256) ||
      (result.status === 301 && result.redirectPath === result.expectedRedirect)
  ).length,
  redirects: ordered.filter((result) => result.expectedRedirect).length,
  maxElapsedMs: elapsedMs,
  result: failures.length === 0 ? 'passed' : 'failed',
  failures,
  identityWarnings,
  files: ordered
}

if (jsonOutput) {
  mkdirSync(dirname(resolve(jsonOutput)), { recursive: true })
  writeFileSync(resolve(jsonOutput), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
}
console.log(
  JSON.stringify({ ...report, files: undefined, failures: report.failures.slice(0, 20) }, null, 2)
)
if (failures.length) process.exitCode = 1

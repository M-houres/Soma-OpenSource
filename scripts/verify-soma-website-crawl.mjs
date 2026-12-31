import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const argument = (name) => {
  const prefix = `--${name}=`
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length)
}

const baseUrl = argument('base-url')?.replace(/\/+$/u, '')
const contentDirectory = argument('content-dir')
const jsonOutput = argument('json-output')
const concurrency = Number(argument('concurrency') ?? '8')
const timeoutMs = Number(argument('timeout-ms') ?? '45000')
if (!baseUrl || !contentDirectory) {
  throw new Error(
    'usage: verify-soma-website-crawl.mjs --base-url=<url> --content-dir=<dir> [--json-output=<path>] [--concurrency=8] [--timeout-ms=45000]'
  )
}
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32) {
  throw new Error('concurrency must be an integer from 1 to 32')
}
if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 120_000) {
  throw new Error('timeout-ms must be an integer from 1000 to 120000')
}

const expectedRedirects = new Map([['connectors.html', '/databases.html']])
const expectedRedirectFor = (path) =>
  expectedRedirects.get(path) ??
  (/^skill-[A-Za-z0-9._-]+\.html$/u.test(path) ? '/skills.html' : null)
const contentRoot = resolve(contentDirectory)
const entries = readFileSync(join(contentRoot, 'SHA256SUMS.txt'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => {
    const match = /^([0-9a-f]{64}) {2}(.+)$/u.exec(line)
    if (!match) throw new Error(`invalid SHA256SUMS line: ${line}`)
    return {
      sha256: match[1],
      path: match[2],
      bytes: statSync(join(contentRoot, match[2])).size
    }
  })

const results = []
let cursor = 0
const worker = async () => {
  while (true) {
    const index = cursor
    cursor += 1
    if (index >= entries.length) return
    const entry = entries[index]
    const url = `${baseUrl}/${entry.path}`
    const expectedRedirect = expectedRedirectFor(entry.path)
    const startedAt = performance.now()
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        redirect: 'manual',
        headers: { 'accept-encoding': 'identity' },
        signal: AbortSignal.timeout(timeoutMs)
      })
      const elapsedMs = Math.round(performance.now() - startedAt)
      if (expectedRedirect) {
        const location = response.headers.get('location')
        results.push({
          path: entry.path,
          url,
          status: response.status,
          location,
          redirectPath: location ? new URL(location, baseUrl).pathname : null,
          expectedStatus: 301,
          expectedRedirect,
          elapsedMs
        })
        continue
      }
      const bytes = Buffer.from(await response.arrayBuffer())
      results.push({
        path: entry.path,
        url,
        status: response.status,
        expectedBytes: entry.bytes,
        bytes: bytes.length,
        expectedSha256: entry.sha256,
        actualSha256: createHash('sha256').update(bytes).digest('hex'),
        elapsedMs
      })
    } catch (error) {
      results.push({
        path: entry.path,
        url,
        status: 0,
        expectedBytes: entry.bytes,
        bytes: 0,
        error: error instanceof Error ? error.message : String(error),
        elapsedMs: Math.round(performance.now() - startedAt)
      })
    }
  }
}

const startedAt = new Date().toISOString()
await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, () => worker()))
const failures = results.filter((result) => {
  const expectedRedirect = expectedRedirectFor(result.path)
  if (expectedRedirect) {
    return result.status !== 301 || result.redirectPath !== expectedRedirect
  }
  return (
    result.status !== 200 ||
    result.bytes !== result.expectedBytes ||
    result.actualSha256 !== result.expectedSha256
  )
})
const elapsed = results.map((result) => result.elapsedMs).sort((left, right) => left - right)
const report = {
  schema: 'soma-website-public-crawl/v1',
  startedAt,
  finishedAt: new Date().toISOString(),
  baseUrl,
  concurrency,
  timeoutMs,
  entries: entries.length,
  checked: results.length,
  failures: failures.length,
  expectedRedirects: entries.filter((entry) => expectedRedirectFor(entry.path)).length,
  p95ElapsedMs: elapsed[Math.ceil(elapsed.length * 0.95) - 1],
  maxElapsedMs: elapsed.at(-1),
  failedPaths: failures.map((result) => ({
    path: result.path,
    status: result.status,
    error: result.error,
    expectedBytes: result.expectedBytes,
    bytes: result.bytes,
    redirectPath: result.redirectPath
  })),
  results: results.sort((left, right) => left.path.localeCompare(right.path))
}

if (jsonOutput) {
  const output = resolve(jsonOutput)
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
}
console.log(
  JSON.stringify(
    {
      ...report,
      results: undefined
    },
    null,
    2
  )
)
if (failures.length) process.exitCode = 1

import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'

const execFileAsync = promisify(execFile)
const scriptPath = resolve('website/scripts/sync-ops-public-cases.mjs')

let server: Server | undefined
let workdir: string | undefined

async function startServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void
): Promise<string> {
  const created = createServer(handler)
  await new Promise<void>((resolveListen, reject) => {
    created.once('error', reject)
    created.listen(0, '127.0.0.1', () => resolveListen())
  })
  server = created
  const address = created.address()
  if (address === null || typeof address === 'string')
    throw new Error('server did not bind a TCP port')
  return 'http://127.0.0.1:' + String(address.port)
}

afterEach(async () => {
  if (server) {
    const closing = server
    server = undefined
    await new Promise<void>((resolveClose) => closing.close(() => resolveClose()))
  }
  if (workdir) {
    const directory = workdir
    workdir = undefined
    await rm(directory, { recursive: true, force: true })
  }
})

function hiddenStore(_req: IncomingMessage, res: ServerResponse): void {
  res.writeHead(503, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ error: { code: 'feature_disabled' } }))
}

async function runScript(
  baseUrl: string,
  args: string[],
  outputPath?: string
): Promise<{ code: number; stdout: string; stderr: string }> {
  const env: NodeJS.ProcessEnv = { ...process.env, SOMA_OPS_URL: baseUrl }
  if (outputPath) env.SOMA_OPS_CASES_OUTPUT = outputPath
  try {
    const result = await execFileAsync(process.execPath, [scriptPath, ...args], {
      env,
      cwd: resolve('.')
    })
    return { code: 0, stdout: String(result.stdout), stderr: String(result.stderr) }
  } catch (error) {
    const failure = error as { code?: number; stdout?: string; stderr?: string }
    return { code: failure.code ?? 1, stdout: failure.stdout ?? '', stderr: failure.stderr ?? '' }
  }
}

const publishedCase = {
  id: 'catalog-1',
  sku: 'CASE-SKU-1',
  caseId: 'case-1',
  slug: 'case-one',
  title: '案例一',
  summary: '摘要',
  description: '描述',
  accessType: 'free',
  priceCents: 0,
  currency: 'CNY',
  version: '1.0.0',
  coverUrl: null,
  listingStatus: 'published',
  isActive: true,
  publishedAt: null,
  sortOrder: 0,
  updatedAt: null,
  metadata: { domain: 'bio', domainTags: [] }
}

describe('sync-ops-public-cases', () => {
  it('accepts a hidden case store as a valid check-only state', async () => {
    const baseUrl = await startServer(hiddenStore)
    const result = await runScript(baseUrl, ['--check'])
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('case store is hidden; catalog comparison skipped')
  })

  it('refuses to overwrite the snapshot while the case store is hidden', async () => {
    const baseUrl = await startServer(hiddenStore)
    workdir = await mkdtemp(join(tmpdir(), 'soma-public-cases-'))
    const result = await runScript(baseUrl, [], join(workdir, 'cases.json'))
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('refusing to overwrite the public-case snapshot')
  })

  it('writes a snapshot and then verifies it unchanged', async () => {
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ items: [publishedCase] }))
    })
    workdir = await mkdtemp(join(tmpdir(), 'soma-public-cases-'))
    const outputPath = join(workdir, 'cases.json')

    const written = await runScript(baseUrl, [], outputPath)
    expect(written.code).toBe(0)
    expect(written.stdout).toContain('wrote 1 published cases')

    const current = await runScript(baseUrl, ['--check'], outputPath)
    expect(current.code).toBe(0)
    expect(current.stdout).toContain('current: 1 published cases')

    await writeFile(outputPath, '{}\n', 'utf8')
    const stale = await runScript(baseUrl, ['--check'], outputPath)
    expect(stale.code).toBe(1)
    expect(stale.stderr).toContain('website public-case snapshot is stale')
  })
})

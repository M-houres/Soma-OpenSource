import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import yaml from 'js-yaml'

import { packSomaCaseDirectory } from '../../scripts/lib/soma-case-package-pack.mjs'
import { signCasePackageArtifact } from '../../scripts/lib/soma-case-package-signing.mjs'
import type { SomaCasePackageArtifact } from '../../src/shared/soma-case-delivery'
import type {
  SomaCommerceCaseProduct,
  SomaCommerceEntitlement
} from '../../src/shared/soma-commerce'

const REPOSITORY_ROOT = resolve(__dirname, '../..')
const SOURCE_CASE_ROOT = join(
  REPOSITORY_ROOT,
  'resources',
  'cases',
  'egfr-protein-evidence-001',
  '1.0.0'
)
const SOURCE_CASE_ID = 'egfr-protein-evidence-001'
const SOURCE_CASE_TITLE = 'EGFR 多域结构证据地图'
const REMOTE_CASE_PUBLIC_BASE_URL = 'https://soma.restin.top/v1/case-packages/'
const REMOTE_CASE_SIGNING_KEY_ID = 'soma-cases-e2e-2026-10'
const SESSION_TOKEN = 'soma-e2e-session-token-for-remote-case-delivery'
const SECOND_SESSION_TOKEN = 'soma-e2e-session-token-for-second-account'
const SECOND_PHONE = '+8613900000000'
const SECOND_CODE = '654321'
const FIXED_SNAPSHOTS = [
  ['data/cache/P00533.json', 'data/snapshots/P00533.json'],
  ['data/cache/1IVO.pdb', 'data/snapshots/1IVO.pdb'],
  ['data/cache/1M14.pdb', 'data/snapshots/1M14.pdb'],
  ['data/cache/3GOP.pdb', 'data/snapshots/3GOP.pdb'],
  ['data/cache/alphafold-P00533.json', 'data/snapshots/alphafold-P00533.json'],
  ['data/cache/AF-P00533-F1-model_v6.pdb', 'data/snapshots/AF-P00533-F1-model_v6.pdb']
] as const

export const REMOTE_CASE_ID = 'remote-egfr-e2e-001'
export const REMOTE_CASE_VERSION = '1.0.0'
export const REMOTE_CASE_TITLE = 'EGFR 多域结构证据地图（远程交付验收）'

export type SomaRemoteCaseSigning = Readonly<{
  keyId: string
  privateKeyPem: string
  publicKeyBase64: string
}>

export const createSomaRemoteCaseSigning = (): SomaRemoteCaseSigning => {
  const keys = generateKeyPairSync('ed25519')
  return {
    keyId: REMOTE_CASE_SIGNING_KEY_ID,
    privateKeyPem: keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    publicKeyBase64: Buffer.from(keys.publicKey.export({ format: 'der', type: 'spki' })).toString(
      'base64'
    )
  }
}

const replaceTextRecursively = async (
  directory: string,
  replacements: readonly (readonly [string, string])[]
): Promise<void> => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      await replaceTextRecursively(path, replacements)
      continue
    }
    if (!entry.isFile()) continue
    const original = await readFile(path)
    let text = original.toString('utf8')
    let changed = false
    for (const [from, to] of replacements) {
      if (!text.includes(from)) continue
      text = text.replaceAll(from, to)
      changed = true
    }
    if (changed) await writeFile(path, text, 'utf8')
  }
}

const bundleFixedSnapshots = async (caseRoot: string): Promise<void> => {
  const bundledByCachePath = new Map<string, string>(FIXED_SNAPSHOTS)
  for (const [cachePath, bundledPath] of FIXED_SNAPSHOTS) {
    const destination = join(caseRoot, ...bundledPath.split('/'))
    await mkdir(dirname(destination), { recursive: true })
    await cp(join(caseRoot, ...cachePath.split('/')), destination)
  }
  const manifestPath = join(caseRoot, 'data', 'manifest.yaml')
  const manifest = yaml.load(await readFile(manifestPath, 'utf8'))
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Remote case fixture has an invalid data manifest.')
  }
  const datasets = (manifest as { datasets?: unknown }).datasets
  if (!Array.isArray(datasets)) {
    throw new Error('Remote case fixture data manifest has no datasets.')
  }
  for (const dataset of datasets) {
    if (!dataset || typeof dataset !== 'object') continue
    const files = (dataset as { files?: unknown }).files
    if (!Array.isArray(files)) continue
    for (const file of files) {
      if (!file || typeof file !== 'object') continue
      const cachePath = (file as { path?: unknown }).path
      if (typeof cachePath !== 'string') continue
      const bundledPath = bundledByCachePath.get(cachePath)
      if (bundledPath) (file as { bundledPath?: string }).bundledPath = bundledPath
    }
  }
  await writeFile(manifestPath, yaml.dump(manifest, { lineWidth: 120, noRefs: true }), 'utf8')

  const lockPath = join(caseRoot, 'data', 'source-lock.json')
  const lock = JSON.parse(await readFile(lockPath, 'utf8')) as { datasets?: unknown }
  if (!Array.isArray(lock.datasets)) {
    throw new Error('Remote case fixture source lock has no datasets.')
  }
  for (const dataset of lock.datasets) {
    if (!dataset || typeof dataset !== 'object') continue
    const cachePath = (dataset as { path?: unknown }).path
    if (typeof cachePath !== 'string') continue
    const bundledPath = bundledByCachePath.get(cachePath)
    if (bundledPath) (dataset as { bundledPath?: string }).bundledPath = bundledPath
  }
  await writeFile(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8')
}

export type RemoteCasePackageFixture = Readonly<{
  caseId: string
  version: string
  title: string
  bytes: Buffer
  artifact: SomaCasePackageArtifact
  product: SomaCommerceCaseProduct
  cleanup: () => Promise<void>
}>

export const buildRemoteCasePackage = async (
  signing: SomaRemoteCaseSigning
): Promise<RemoteCasePackageFixture> => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'soma-remote-case-e2e-'))
  const caseRoot = join(temporaryRoot, REMOTE_CASE_ID)
  try {
    await cp(SOURCE_CASE_ROOT, caseRoot, { recursive: true })
    await replaceTextRecursively(caseRoot, [
      [SOURCE_CASE_ID, REMOTE_CASE_ID],
      [SOURCE_CASE_TITLE, REMOTE_CASE_TITLE]
    ])
    await bundleFixedSnapshots(caseRoot)
    execFileSync(
      process.execPath,
      [
        join(REPOSITORY_ROOT, 'scripts', 'verify-soma-case-package.mjs'),
        '--case',
        caseRoot,
        '--mode',
        'execute',
        '--fresh'
      ],
      {
        cwd: REPOSITORY_ROOT,
        env: { ...process.env, NODE_OPTIONS: '' },
        encoding: 'utf8',
        timeout: 300_000,
        maxBuffer: 8 * 1024 * 1024,
        stdio: 'pipe'
      }
    )
    const packed = await packSomaCaseDirectory({ caseRoot })
    const signed = signCasePackageArtifact({
      caseId: packed.caseId,
      version: packed.version,
      zipBytes: packed.zipBytes,
      publicBaseUrl: REMOTE_CASE_PUBLIC_BASE_URL,
      signingKeyId: signing.keyId,
      privateKeyPem: signing.privateKeyPem
    })
    const product: SomaCommerceCaseProduct = {
      id: 'a3f48a48-6513-4af2-a64d-441ded55bc76',
      sku: 'REMOTE_CASE_EGFR_E2E',
      caseId: REMOTE_CASE_ID,
      slug: REMOTE_CASE_ID,
      title: REMOTE_CASE_TITLE,
      summary: '远程交付验收案例：从签名目录领取、下载、导入并真实执行 EGFR 结构证据流程。',
      description:
        '由本机签名运营服务提供的远程专供案例，用于验证目录、权益、签名包、单次下载、导入和重启恢复。',
      accessType: 'free',
      priceCents: 0,
      currency: 'CNY',
      version: REMOTE_CASE_VERSION,
      coverUrl: null,
      isActive: true,
      listingStatus: 'published',
      publishedAt: '2026-10-22T00:00:00.000Z',
      sortOrder: 0,
      metadata: {
        domain: '蛋白质研究',
        domainTags: ['结构生物学', '远程交付', '签名验收'],
        casePackageArtifact: signed.metadata.casePackageArtifact
      },
      createdAt: '2026-10-22T00:00:00.000Z',
      updatedAt: '2026-10-22T00:00:00.000Z'
    }
    return {
      caseId: REMOTE_CASE_ID,
      version: REMOTE_CASE_VERSION,
      title: REMOTE_CASE_TITLE,
      bytes: packed.zipBytes,
      artifact: signed.metadata.casePackageArtifact,
      product,
      cleanup: async () => {
        await rm(temporaryRoot, { recursive: true, force: true })
      }
    }
  } catch (error) {
    await rm(temporaryRoot, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
}

type JsonBody = Record<string, unknown>

const readJsonBody = async (request: IncomingMessage): Promise<JsonBody> => {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += buffer.byteLength
    if (bytes > 64 * 1024) throw new Error('Request body is too large.')
    chunks.push(buffer)
  }
  if (chunks.length === 0) return {}
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Request body must be a JSON object.')
  }
  return value as JsonBody
}

const sendJson = (response: ServerResponse, status: number, value: unknown): void => {
  const body = Buffer.from(JSON.stringify(value))
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.byteLength),
    'cache-control': 'no-store'
  })
  response.end(body)
}

const sendError = (response: ServerResponse, status: number, code: string, message: string) => {
  sendJson(response, status, { error: { code, message } })
}

const routedUrl = (request: IncomingMessage): URL => {
  const direct = new URL(request.url ?? '/', 'http://127.0.0.1')
  try {
    const decoded = decodeURIComponent(direct.pathname.slice(1))
    if (/^https?:\/\//u.test(decoded)) return new URL(decoded)
  } catch {
    // Fall through to the direct local path for health checks and fixture diagnostics.
  }
  return direct
}

export type RemoteCaseOpsServer = Readonly<{
  origin: string
  requests: readonly string[]
  downloadCount: () => number
  withdraw: () => void
  close: () => Promise<void>
}>

export const startRemoteCaseOpsServer = async (
  fixture: RemoteCasePackageFixture
): Promise<RemoteCaseOpsServer> => {
  const firstAccount = {
    id: '3510c77d-b431-4ef3-b12f-49761a86f462',
    phone: '+8613800000000',
    status: 'active' as const,
    displayName: null,
    phoneVerifiedAt: '2026-10-22T00:00:00.000Z',
    createdAt: '2026-10-22T00:00:00.000Z',
    balance: 0,
    balanceUnit: 'SOMA_POINTS' as const
  }
  const secondAccount = {
    id: '7dd62aa5-13f8-4d48-b5e7-2c8bd51a6c1e',
    phone: SECOND_PHONE,
    status: 'active' as const,
    displayName: null,
    phoneVerifiedAt: '2026-10-22T00:00:00.000Z',
    createdAt: '2026-10-22T00:00:00.000Z',
    balance: 0,
    balanceUnit: 'SOMA_POINTS' as const
  }
  const accountsByToken = new Map([
    [SESSION_TOKEN, firstAccount],
    [SECOND_SESSION_TOKEN, secondAccount]
  ])
  const requests: string[] = []
  const entitlements = new Map<string, SomaCommerceEntitlement>()
  const capabilities = new Map<
    string,
    Readonly<{ token: string; used: boolean; expiresAt: string }>
  >()
  let withdrawn = false
  let downloads = 0

  const server = createServer(async (request, response) => {
    try {
      const url = routedUrl(request)
      const method = request.method ?? 'GET'
      requests.push(`${method} ${url.pathname}${url.search}`)
      const authorization = request.headers.authorization
      const sessionToken = authorization?.startsWith('Bearer ')
        ? authorization.slice('Bearer '.length)
        : undefined
      const account = sessionToken ? accountsByToken.get(sessionToken) : undefined
      const authenticated = Boolean(account)
      const currentEntitlement = (): SomaCommerceEntitlement | undefined => {
        const entitlement = sessionToken ? entitlements.get(sessionToken) : undefined
        return entitlement
          ? {
              ...entitlement,
              caseListingStatus: withdrawn ? 'suspended' : 'published',
              caseIsActive: !withdrawn
            }
          : undefined
      }

      if (method === 'GET' && url.pathname === '/healthz') {
        sendJson(response, 200, { status: 'ok' })
        return
      }
      if (method === 'GET' && url.pathname === '/v1/config/public') {
        sendJson(response, 200, {
          announcement: null,
          customerService: null,
          features: { caseStore: true, account: true, payments: false },
          site: {
            siteName: 'Soma E2E Operations',
            baseUrl: 'https://soma.restin.top',
            maintenanceMode: false,
            maintenanceMessage: '',
            allowedPlatforms: ['windows']
          }
        })
        return
      }
      if (method === 'GET' && url.pathname === '/v1/catalog/cases') {
        sendJson(response, 200, { items: withdrawn ? [] : [fixture.product] })
        return
      }
      if (method === 'GET' && url.pathname.startsWith('/v1/catalog/cases/')) {
        const slug = decodeURIComponent(url.pathname.slice('/v1/catalog/cases/'.length))
        if (withdrawn || (slug !== fixture.caseId && slug !== fixture.product.slug)) {
          sendError(response, 404, 'case_not_found', 'Case not found.')
          return
        }
        sendJson(response, 200, { case: fixture.product })
        return
      }
      if (method === 'POST' && url.pathname === '/v1/auth/phone/code') {
        await readJsonBody(request)
        sendJson(response, 200, { accepted: true, expiresInSeconds: 300, resendInSeconds: 60 })
        return
      }
      if (method === 'POST' && url.pathname === '/v1/auth/phone/verify') {
        const body = await readJsonBody(request)
        const login =
          body.phone === firstAccount.phone && body.code === '123456'
            ? { token: SESSION_TOKEN, account: firstAccount }
            : body.phone === secondAccount.phone && body.code === SECOND_CODE
              ? { token: SECOND_SESSION_TOKEN, account: secondAccount }
              : undefined
        if (!login) {
          sendError(response, 401, 'invalid_code', 'Invalid verification code.')
          return
        }
        sendJson(response, 200, {
          token: login.token,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          user: login.account,
          isNewUser: true,
          trialPointsGranted: 0
        })
        return
      }
      if (method === 'GET' && url.pathname === '/v1/auth/session') {
        if (!authenticated) {
          sendError(response, 401, 'authentication_required', 'Sign in required.')
          return
        }
        sendJson(response, 200, { user: account })
        return
      }
      if (method === 'POST' && url.pathname === '/v1/auth/logout') {
        if (!authenticated || !sessionToken) {
          sendError(response, 401, 'authentication_required', 'Sign in required.')
          return
        }
        capabilities.delete(sessionToken)
        sendJson(response, 200, { loggedOut: true })
        return
      }
      if (method === 'GET' && url.pathname === '/v1/me/cases') {
        if (!authenticated) {
          sendError(response, 401, 'authentication_required', 'Sign in required.')
          return
        }
        const current = currentEntitlement()
        sendJson(response, 200, { items: current ? [current] : [] })
        return
      }
      if (method === 'POST' && url.pathname === '/v1/cases/claim-free-placeholder') {
        sendError(response, 404, 'not_found', 'Not found.')
        return
      }
      const claimMatch = url.pathname.match(/^\/v1\/cases\/([^/]+)\/claim-free$/u)
      if (method === 'POST' && claimMatch) {
        if (!authenticated || !sessionToken) {
          sendError(response, 401, 'authentication_required', 'Sign in required.')
          return
        }
        if (withdrawn || decodeURIComponent(claimMatch[1] ?? '') !== fixture.product.id) {
          sendError(response, 404, 'case_not_found', 'Case not found.')
          return
        }
        if (!entitlements.has(sessionToken)) {
          entitlements.set(sessionToken, {
            id: randomUUID(),
            caseProductId: fixture.product.id,
            caseId: fixture.caseId,
            caseSku: fixture.product.sku,
            caseSlug: fixture.product.slug,
            caseTitle: fixture.title,
            caseVersion: fixture.version,
            caseListingStatus: 'published',
            caseIsActive: true,
            source: 'e2e-claim-free',
            grantedAt: new Date().toISOString()
          })
        }
        sendJson(response, 201, { claimed: true })
        return
      }
      const descriptorMatch = url.pathname.match(/^\/v1\/me\/cases\/([^/]+)\/package$/u)
      if (method === 'GET' && descriptorMatch) {
        if (!authenticated) {
          sendError(response, 401, 'authentication_required', 'Sign in required.')
          return
        }
        if (
          withdrawn ||
          !currentEntitlement() ||
          decodeURIComponent(descriptorMatch[1] ?? '') !== fixture.caseId ||
          url.searchParams.get('version') !== fixture.version
        ) {
          sendError(response, 404, 'case_package_unavailable', 'Package unavailable.')
          return
        }
        sendJson(response, 200, {
          case: {
            ...fixture.product,
            metadata: {
              ...fixture.product.metadata,
              casePackageArtifact: fixture.artifact
            }
          }
        })
        return
      }
      const capabilityMatch = url.pathname.match(/^\/v1\/me\/cases\/([^/]+)\/package-capability$/u)
      if (method === 'POST' && capabilityMatch) {
        await readJsonBody(request)
        if (!authenticated) {
          sendError(response, 401, 'authentication_required', 'Sign in required.')
          return
        }
        if (
          withdrawn ||
          !currentEntitlement() ||
          decodeURIComponent(capabilityMatch[1] ?? '') !== fixture.caseId ||
          url.searchParams.get('version') !== fixture.version
        ) {
          sendError(response, 404, 'case_package_unavailable', 'Package unavailable.')
          return
        }
        const capability = {
          token: `${randomUUID()}${randomUUID()}`.replaceAll('-', ''),
          used: false,
          expiresAt: new Date(Date.now() + 120_000).toISOString()
        }
        capabilities.set(sessionToken!, capability)
        sendJson(response, 200, {
          token: capability.token,
          headerName: 'x-soma-case-download-capability',
          expiresAt: capability.expiresAt
        })
        return
      }
      if (method === 'GET' && url.pathname.startsWith('/v1/case-packages/')) {
        const presented = request.headers['x-soma-case-download-capability']
        const capability = sessionToken ? capabilities.get(sessionToken) : undefined
        if (
          !authenticated ||
          !capability ||
          capability.used ||
          Date.parse(capability.expiresAt) <= Date.now() ||
          presented !== capability.token
        ) {
          sendError(response, 404, 'case_download_not_authorized', 'Download not authorized.')
          return
        }
        capabilities.set(sessionToken!, { ...capability, used: true })
        downloads += 1
        response.writeHead(200, {
          'content-type': 'application/zip',
          'content-length': String(fixture.bytes.byteLength),
          'cache-control': 'private, no-store'
        })
        response.end(fixture.bytes)
        return
      }

      if (method === 'GET' && url.pathname === '/v1/me/balance') {
        sendJson(response, 200, {
          balance: 0,
          unit: 'SOMA_POINTS',
          pointsPerYuan: 100,
          currency: 'CNY',
          trial: null
        })
        return
      }
      if (method === 'GET' && url.pathname === '/v1/me/devices') {
        sendJson(response, 200, { items: [] })
        return
      }
      if (method === 'GET' && url.pathname === '/v1/catalog/packages') {
        sendJson(response, 200, { items: [] })
        return
      }
      if (method === 'GET' && url.pathname === '/v1/catalog/campaigns') {
        sendJson(response, 200, { items: [] })
        return
      }
      if (
        method === 'GET' &&
        ['/v1/me/ledger', '/v1/me/orders', '/v1/me/usage'].includes(url.pathname)
      ) {
        sendJson(response, 200, { items: [] })
        return
      }
      sendError(response, 404, 'not_found', 'Not found.')
    } catch (error) {
      sendError(
        response,
        500,
        'fixture_error',
        error instanceof Error ? error.message : String(error)
      )
    }
  })

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Remote case operations fixture has no TCP port.')
  }
  return {
    origin: `http://127.0.0.1:${address.port}`,
    requests,
    downloadCount: () => downloads,
    withdraw: () => {
      withdrawn = true
    },
    close: async () => {
      server.closeAllConnections()
      await new Promise<void>((resolveClose, rejectClose) =>
        server.close((error) => (error ? rejectClose(error) : resolveClose()))
      )
    }
  }
}

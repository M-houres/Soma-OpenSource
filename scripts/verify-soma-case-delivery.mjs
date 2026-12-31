import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const baseUrl = (process.env.SOMA_OPS_URL?.trim() || 'https://soma.restin.top').replace(/\/+$/u, '')
const sessionPath = resolve(process.env.SOMA_SESSION_FILE || '.scratch/g5-production-case-session.json')
const evidencePath = resolve(
  process.env.SOMA_CASE_DELIVERY_EVIDENCE ||
    `.artifacts/audit-r2/stage3/case-delivery-${new Date().toISOString().replace(/\D/gu, '').slice(0, 14)}.json`
)

const expectedCases = [
  {
    caseId: 'tp53-protein-evidence-001',
    version: '1.0.0',
    sha256: 'dae3a1886c4ddb7a28866974642eec7786aed2ebcbc8ce073a8f41fe8d5f5e40',
    bytes: 131556
  },
  {
    caseId: 'geo-breast-cancer-deg-001',
    version: '1.0.0',
    sha256: '2c98e3133f43065f22f776b04219257e4c68979b1e928a3e44062f49609fcaa8',
    bytes: 1009856
  },
  {
    caseId: 'nhanes-cardiometabolic-whr-001',
    version: '1.0.1',
    sha256: '3f3442c074cc15755f5af4a1a4d3c5157b9f7954543d86a5713da017eaea8b9e',
    bytes: 106458
  },
  {
    caseId: 'pubmed-evidence-map-001',
    version: '1.0.0',
    sha256: '2f36632dc3981669f70088a8b83b3d3b2da650235e5d9cdbe212cf4fd20751fc',
    bytes: 219700
  }
]

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const session = JSON.parse(await readFile(sessionPath, 'utf8'))
assert(typeof session.token === 'string' && session.token.length > 20, 'The production session token is missing.')
assert(session.expiresAt && new Date(session.expiresAt).getTime() > Date.now(), 'The production session is expired.')
const token = session.token

const request = async (path, { method = 'GET', tokenOverride = token, body, headers = {} } = {}) => {
  const requestHeaders = {
    accept: 'application/json',
    'user-agent': 'Soma-Production-Case-Delivery/1.0',
    authorization: `Bearer ${tokenOverride}`,
    ...headers
  }
  if (body !== undefined) requestHeaders['content-type'] = 'application/json'
  const response = await fetch(path.startsWith('http') ? path : `${baseUrl}${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(60_000)
  })
  const text = await response.text()
  let payload = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }
  if (!response.ok) {
    throw new Error(
      `${method} ${path} failed with HTTP ${response.status}: ${payload?.error?.code ?? 'unknown_error'}`
    )
  }
  return { response, payload }
}

const download = async (path, headers) => {
  const response = await fetch(path, {
    headers: {
      authorization: `Bearer ${token}`,
      'user-agent': 'Soma-Production-Case-Delivery/1.0',
      ...headers
    },
    redirect: 'error',
    signal: AbortSignal.timeout(180_000)
  })
  if (!response.ok) throw new Error(`Package download failed with HTTP ${response.status}.`)
  const chunks = []
  for await (const chunk of response.body) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks)
}

const result = {
  schema: 'soma-production-case-delivery-verification/v1',
  baseUrl,
  startedAt: new Date().toISOString(),
  accountId: session.accountId,
  entitlementsBefore: null,
  cases: []
}

const catalog = (await request('/v1/catalog/cases')).payload
assert(Array.isArray(catalog.items), 'The public catalog is malformed.')
assert(catalog.items.length === 6, `Expected 6 published cases, received ${catalog.items.length}.`)
assert(
  catalog.items.every((item) => item.accessType === 'free' && item.priceCents === 0),
  'A published case is not free.'
)

const before = (await request('/v1/me/cases')).payload
result.entitlementsBefore = Array.isArray(before.items) ? before.items.length : 0

for (const expected of expectedCases) {
  const product = catalog.items.find((item) => item.caseId === expected.caseId)
  assert(product, `Published case ${expected.caseId} is missing from the public catalog.`)
  assert(product.version === expected.version, `Public version for ${expected.caseId} changed.`)
  const claim = await request(`/v1/cases/${encodeURIComponent(product.id)}/claim-free`, { method: 'POST' })
  const descriptor = (await request(
    `/v1/me/cases/${encodeURIComponent(expected.caseId)}/package?version=${encodeURIComponent(expected.version)}`
  )).payload
  const artifact = descriptor.case?.metadata?.casePackageArtifact
  assert(artifact, `Entitled descriptor for ${expected.caseId} has no package artifact.`)
  assert(artifact.sha256 === expected.sha256, `Entitled descriptor for ${expected.caseId} has the wrong hash.`)
  assert(artifact.bytes === expected.bytes, `Entitled descriptor for ${expected.caseId} has the wrong size.`)

  const capability = (await request(
    `/v1/me/cases/${encodeURIComponent(expected.caseId)}/package-capability?version=${encodeURIComponent(expected.version)}`,
    { method: 'POST', body: {} }
  )).payload
  assert(capability.token, `No download capability was issued for ${expected.caseId}.`)
  const bytes = await download(artifact.url, { [capability.headerName]: capability.token })
  const digest = createHash('sha256').update(bytes).digest('hex')
  assert(bytes.length === expected.bytes, `Downloaded bytes for ${expected.caseId} do not match.`)
  assert(digest === expected.sha256, `Downloaded hash for ${expected.caseId} does not match.`)

  result.cases.push({
    caseId: expected.caseId,
    version: expected.version,
    alreadyClaimed: claim.payload?.alreadyClaimed === true,
    entitlementId: claim.payload?.entitlementId,
    bytes: bytes.length,
    sha256: digest,
    signingKeyId: artifact.signingKeyId,
    downloadVerified: true
  })
}

const after = (await request('/v1/me/cases')).payload
result.entitlementsAfter = Array.isArray(after.items) ? after.items.length : 0
assert(
  expectedCases.every((expected) =>
    after.items.some((entitlement) => entitlement.caseId === expected.caseId)
  ),
  'The entitled case list does not contain every verified case.'
)
result.completedAt = new Date().toISOString()
await mkdir(dirname(evidencePath), { recursive: true })
await writeFile(evidencePath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)

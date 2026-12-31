import { createHmac, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { buildSomaCasePublicPreviews } from './lib/soma-case-public-previews.mjs'

const baseUrl = (process.env.SOMA_OPS_URL?.trim() || 'https://soma.restin.top').replace(/\/+$/u, '')
const adminEmail = process.env.ADMIN_EMAIL?.trim()
const adminPassword = process.env.ADMIN_PASSWORD
const totpSecret = process.env.TOTP_SECRET?.trim()
const evidencePath = resolve(
  process.env.SOMA_CASE_PUBLICATION_EVIDENCE ||
    `.artifacts/audit-r2/stage3/case-publication-${new Date().toISOString().replace(/\D/gu, '').slice(0, 14)}.json`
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

const publicPreviews = buildSomaCasePublicPreviews()

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const base32Decode = (value) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const normalized = value.toUpperCase().replace(/=+$/gu, '')
  let bits = 0
  let buffer = 0
  const bytes = []
  for (const character of normalized) {
    const index = alphabet.indexOf(character)
    if (index < 0) throw new Error('The MFA secret is not valid base32.')
    buffer = (buffer << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

const totp = (secret) => {
  const counter = Math.floor(Date.now() / 30_000)
  const message = Buffer.alloc(8)
  message.writeUInt32BE(Math.floor(counter / 0x1_0000_0000), 0)
  message.writeUInt32BE(counter >>> 0, 4)
  const digest = createHmac('sha1', base32Decode(secret)).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const value =
    (((digest[offset] & 0x7f) << 24) |
      ((digest[offset + 1] & 0xff) << 16) |
      ((digest[offset + 2] & 0xff) << 8) |
      (digest[offset + 3] & 0xff)) %
    1_000_000
  return String(value).padStart(6, '0')
}

const request = async (path, { method = 'GET', token, body, idempotencyKey } = {}) => {
  const headers = {
    accept: 'application/json',
    'user-agent': 'Soma-Audited-Case-Publisher/1.0'
  }
  if (token) headers.authorization = `Bearer ${token}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000)
  })
  const text = await response.text()
  let payload = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = { raw: text.slice(0, 200) }
    }
  }
  if (!response.ok) {
    throw new Error(
      `${method} ${path} failed with HTTP ${response.status}: ${payload?.error?.code ?? 'unknown_error'}`
    )
  }
  return payload
}

assert(adminEmail, 'ADMIN_EMAIL is required.')
assert(adminPassword, 'ADMIN_PASSWORD is required.')

const result = {
  schema: 'soma-audited-case-publication/v1',
  baseUrl,
  startedAt: new Date().toISOString(),
  adminEmail,
  cases: [],
  catalog: null,
  logout: false
}

let token = null
try {
  const login = await request('/v1/admin/auth/login', {
    method: 'POST',
    body: { email: adminEmail, password: adminPassword }
  })
  if (login.mfaRequired) {
    assert(totpSecret, 'TOTP_SECRET is required for an administrator with MFA enabled.')
    const verified = await request('/v1/admin/auth/mfa/verify', {
      method: 'POST',
      body: { challengeToken: login.challengeToken, code: totp(totpSecret) }
    })
    token = verified.token
    result.mfa = 'verified-existing'
  } else {
    token = login.token
    result.mfa = login.mfaEnrollmentRequired ? 'enrolled-during-run' : 'already-enrolled'
    if (login.mfaEnrollmentRequired) {
      const enrollment = await request('/v1/admin/auth/mfa/enrollment/start', {
        method: 'POST',
        token
      })
      assert(enrollment.secret, 'MFA enrollment did not return a secret.')
      await request('/v1/admin/auth/mfa/enrollment/confirm', {
        method: 'POST',
        token,
        body: { code: totp(enrollment.secret) }
      })
    }
  }
  assert(token, 'Administrator login did not return a session.')

  const adminCases = await request('/v1/admin/case-products', { token })
  assert(Array.isArray(adminCases.items), 'Administrator case catalog is malformed.')

  for (const expected of expectedCases) {
    const product = adminCases.items.find((item) => item.caseId === expected.caseId)
    assert(product, `Case ${expected.caseId} is missing from production.`)
    assert(product.version === expected.version, `Case ${expected.caseId} version changed unexpectedly.`)
    assert(product.accessType === 'free', `Case ${expected.caseId} is no longer free.`)
    assert(product.priceCents === 0, `Case ${expected.caseId} has a non-zero price.`)
    const artifact = product.metadata?.casePackageArtifact
    assert(artifact, `Case ${expected.caseId} has no signed package descriptor.`)
    assert(artifact.sha256 === expected.sha256, `Case ${expected.caseId} package hash changed.`)
    assert(artifact.bytes === expected.bytes, `Case ${expected.caseId} package size changed.`)
    assert(artifact.signingKeyId, `Case ${expected.caseId} package has no signing key ID.`)
    assert(artifact.signatureBase64, `Case ${expected.caseId} package has no signature.`)
    const expectedPreview = publicPreviews[`${expected.caseId}@${expected.version}`]
    assert(expectedPreview, `Case ${expected.caseId} has no public research preview.`)

    let published = product
    let action = 'already-published'
    const needsPublication = product.listingStatus !== 'published' || product.isActive !== true
    const needsPreview = !isDeepStrictEqual(product.metadata?.publicPreview, expectedPreview)
    if (needsPublication) {
      assert(product.listingStatus === 'draft', `Case ${expected.caseId} is ${product.listingStatus}, not draft.`)
    }
    if (needsPublication || needsPreview) {
      const response = await request(`/v1/admin/case-products/${product.id}`, {
        method: 'PATCH',
        token,
        idempotencyKey: randomUUID(),
        body: {
          ...(needsPublication ? { listingStatus: 'published', isActive: true } : {}),
          ...(needsPreview ? { metadata: { publicPreview: expectedPreview } } : {})
        }
      })
      published = response.caseProduct
      action = needsPublication
        ? needsPreview
          ? 'published-with-public-preview'
          : 'published'
        : 'public-preview-updated'
    }
    assert(published.listingStatus === 'published', `Case ${expected.caseId} did not become published.`)
    assert(published.isActive === true, `Case ${expected.caseId} did not become active.`)
    assert(published.publishedAt, `Case ${expected.caseId} has no publication timestamp.`)
    assert(
      isDeepStrictEqual(published.metadata?.publicPreview, expectedPreview),
      `Case ${expected.caseId} does not expose its current public research preview.`
    )
    result.cases.push({
      caseId: expected.caseId,
      productId: product.id,
      version: expected.version,
      packageSha256: expected.sha256,
      packageBytes: expected.bytes,
      signingKeyId: artifact.signingKeyId,
      action,
      publicPreview: needsPreview ? 'written' : 'current',
      publishedAt: published.publishedAt
    })
  }

  const catalog = await request('/v1/catalog/cases')
  assert(Array.isArray(catalog.items), 'Public case catalog is malformed.')
  for (const expected of expectedCases) {
    const item = catalog.items.find((entry) => entry.caseId === expected.caseId)
    assert(item, `Published case ${expected.caseId} is missing from the public catalog.`)
    assert(item.accessType === 'free' && item.priceCents === 0, `Public case ${expected.caseId} is not free.`)
    assert(!item.metadata?.casePackageArtifact, `Public case ${expected.caseId} leaked its package locator.`)
    assert(
      isDeepStrictEqual(
        item.metadata?.publicPreview,
        publicPreviews[`${expected.caseId}@${expected.version}`]
      ),
      `Public case ${expected.caseId} is missing its research preview.`
    )
    const detail = await request(`/v1/catalog/cases/${encodeURIComponent(expected.caseId)}`)
    assert(detail.case?.caseId === expected.caseId, `Public detail for ${expected.caseId} is missing.`)
    assert(!detail.case?.metadata?.casePackageArtifact, `Public detail for ${expected.caseId} leaked its package locator.`)
    assert(
      isDeepStrictEqual(
        detail.case?.metadata?.publicPreview,
        publicPreviews[`${expected.caseId}@${expected.version}`]
      ),
      `Public detail for ${expected.caseId} is missing its research preview.`
    )
  }
  result.catalog = {
    total: catalog.items.length,
    allFree: catalog.items.every((item) => item.accessType === 'free' && item.priceCents === 0),
    targetCaseIds: expectedCases.map((item) => item.caseId)
  }

  await request('/v1/admin/auth/logout', { method: 'POST', token })
  result.logout = true
  result.completedAt = new Date().toISOString()
  await mkdir(dirname(evidencePath), { recursive: true })
  await writeFile(evidencePath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
} finally {
  if (token && !result.logout) {
    try {
      await request('/v1/admin/auth/logout', { method: 'POST', token })
    } catch {
      // The original publication error is more useful than a logout failure.
    }
  }
}

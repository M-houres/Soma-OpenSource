import { createHash, createHmac, createPublicKey, randomUUID, verify } from 'node:crypto'
import pg from 'pg'

const { Pool } = pg
const BASE_URL = process.env.SOMA_OPS_INTERNAL_URL ?? 'http://127.0.0.1:8088'
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const runId = randomUUID()
const result = {
  runId,
  startedAt: new Date().toISOString(),
  checks: {},
  cleanup: {}
}

let user = null

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const idem = (name) => `production-transaction-${runId}-${name}`
const maskPhone = (phone) => `${phone.slice(0, 4)}***${phone.slice(-4)}`

const request = async (
  path,
  { method = 'GET', token, body, idempotencyKey, expectedStatus, headers = {} } = {}
) => {
  const requestHeaders = {
    accept: 'application/json',
    'user-agent': 'Soma-Production-Transaction-Rehearsal/1.0',
    ...headers
  }
  if (token) requestHeaders.authorization = `Bearer ${token}`
  if (body !== undefined) requestHeaders['content-type'] = 'application/json'
  if (idempotencyKey) requestHeaders['idempotency-key'] = idempotencyKey

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(180_000)
  })
  const text = await response.text()
  let payload = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = { raw: text.slice(0, 500) }
    }
  }
  if (expectedStatus !== undefined && response.status !== expectedStatus) {
    const error = new Error(
      `${method} ${path} returned ${response.status}; expected ${expectedStatus}`
    )
    error.status = response.status
    error.payload = payload
    throw error
  }
  if (!response.ok) {
    const code = payload?.error?.code ?? 'http_error'
    const error = new Error(`${method} ${path} failed with ${response.status} ${code}`)
    error.status = response.status
    error.payload = payload
    throw error
  }
  return { payload, headers: response.headers, status: response.status, text }
}

const createQaUser = async () => {
  const rawPhone = `198${Math.floor(Math.random() * 100_000_000)
    .toString()
    .padStart(8, '0')}`
  const normalizedPhone = `+86${rawPhone}`
  const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')
  const verificationId = randomUUID()
  const codeHash = createHmac('sha256', process.env.OTP_PEPPER)
    .update(`${verificationId}:${normalizedPhone}:${code}`, 'utf8')
    .digest('hex')

  await pool.query(
    `INSERT INTO phone_verifications (
       id, phone, code_hash, status, provider, request_ip, expires_at, sent_at
     ) VALUES ($1, $2, $3, 'sent', 'production-rehearsal', '127.0.0.1',
               now() + interval '10 minutes', now())`,
    [verificationId, normalizedPhone, codeHash]
  )

  const login = await request('/v1/auth/phone/verify', {
    method: 'POST',
    body: {
      phone: rawPhone,
      code,
      device: {
        deviceKey: `production-transaction-${runId}`,
        platform: 'windows',
        appVersion: '1.0.0-rehearsal'
      }
    }
  })
  assert(login.payload?.token, 'The production QA user did not receive a session.')
  assert(login.payload.user?.id, 'The production QA user did not return an account id.')
  assert(login.payload.isNewUser === true, 'The production QA user was not newly created.')

  return {
    phone: normalizedPhone,
    maskedPhone: maskPhone(normalizedPhone),
    token: login.payload.token,
    userId: login.payload.user.id
  }
}

const deleteUser = async () => {
  if (!user) return false
  try {
    await request('/v1/me/delete', {
      method: 'POST',
      token: user.token,
      body: { confirmation: 'DELETE_MY_SOMA_ACCOUNT' },
      idempotencyKey: idem('delete-user')
    })
    return true
  } catch {
    return false
  }
}

const publicKeyFromEnvironment = () => {
  const encoded =
    process.env.CASE_PACKAGE_SIGNING_PUBLIC_KEY ?? process.env.CASE_PACKAGE_PUBLIC_KEY ?? ''
  const value = encoded.trim()
  assert(value, 'CASE_PACKAGE_SIGNING_PUBLIC_KEY is required.')
  if (value.includes('BEGIN PUBLIC KEY')) return createPublicKey(value)
  return createPublicKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'spki' })
}

const verifyArtifact = (artifact, caseId, version, publicKey) => {
  const payload = Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      caseId,
      version,
      url: artifact.url,
      sha256: artifact.sha256,
      bytes: artifact.bytes,
      signingKeyId: artifact.signingKeyId
    }),
    'utf8'
  )
  return verify(null, payload, publicKey, Buffer.from(artifact.signatureBase64, 'base64'))
}

try {
  assert(process.env.OTP_PEPPER, 'OTP_PEPPER is required.')

  user = await createQaUser()
  result.user = { id: user.userId, phone: user.maskedPhone }

  const startBalance = await request('/v1/me/balance', { token: user.token })
  assert(startBalance.payload.availableBalance > 0, 'The QA account did not receive quota.')
  assert(startBalance.payload.trial?.active === true, 'The QA account has no active trial grant.')
  assert(
    startBalance.payload.trial.eligibleModelKeys.includes('deepseek-flash'),
    'The trial does not include the managed model.'
  )

  const catalog = await request('/v1/catalog/models')
  const model = catalog.payload.items.find((item) => item.modelKey === 'deepseek-flash')
  assert(model, 'The public catalog does not expose deepseek-flash.')
  assert(model.maxOutputTokens > 0, 'The public model has no output limit.')

  const callId = `qa-transaction-${runId}`
  const completion = await request('/v1/model-gateway/chat/completions', {
    method: 'POST',
    token: user.token,
    headers: {
      'x-soma-call-id': callId,
      'x-soma-session-id': `qa-session-${runId}`,
      'x-soma-framework-id': 'codex'
    },
    body: {
      model: 'deepseek-flash',
      messages: [{ role: 'user', content: 'Reply with exactly SOMA_PRODUCTION_QA_OK.' }],
      max_tokens: 16,
      stream: false
    }
  })
  const usageId = completion.headers.get('x-soma-usage-id')
  const chargedPoints = Number(completion.headers.get('x-soma-charged-points') ?? '0')
  const balanceAfterCall = Number(completion.headers.get('x-soma-balance-after') ?? '0')
  assert(usageId, 'The model gateway did not return a usage id.')
  assert(chargedPoints > 0, 'The managed model call was not charged.')
  assert(balanceAfterCall < startBalance.payload.availableBalance, 'The balance did not decrease.')
  assert(completion.payload?.choices?.length > 0, 'The managed model returned no choice.')

  const afterCallBalance = await request('/v1/me/balance', { token: user.token })
  assert(
    afterCallBalance.payload.availableBalance === balanceAfterCall,
    'The reported post-call balance does not match the wallet.'
  )

  const usage = await request('/v1/me/usage?limit=20&offset=0', { token: user.token })
  const usageItem = usage.payload.items.find((item) => item.id === usageId)
  assert(usageItem, 'The managed model usage record was not persisted.')
  assert(usageItem.modelKey === 'deepseek-flash', 'The usage record has the wrong model.')
  assert(usageItem.callId === callId, 'The usage record lost its call attribution.')
  assert(usageItem.chargedPoints === chargedPoints, 'The usage charge does not match the response.')

  const ledger = await request('/v1/me/ledger?limit=100&offset=0', { token: user.token })
  const usageEntry = ledger.payload.items.find(
    (item) => item.referenceType === 'usage' && item.referenceId === usageId
  )
  assert(usageEntry, 'The usage charge is missing from the user ledger.')
  assert(usageEntry.entryType === 'usage_charge', 'The usage ledger entry has the wrong type.')
  assert(usageEntry.amount === -chargedPoints, 'The usage ledger amount is inconsistent.')

  result.checks.managedModel = {
    modelKey: model.modelKey,
    callId,
    usageId,
    chargedPoints,
    balanceBefore: startBalance.payload.availableBalance,
    balanceAfter: afterCallBalance.payload.availableBalance,
    ledgerEntryId: usageEntry.id
  }

  const cases = await request('/v1/catalog/cases')
  const caseProduct =
    cases.payload.items.find((item) => item.caseId === 'semaglutide-hfpef-replication-001') ??
    cases.payload.items.find((item) => item.accessType === 'free')
  assert(caseProduct, 'No free published case is available.')
  assert(caseProduct.accessType === 'free', 'The selected case is not free.')

  const claim = await request(`/v1/cases/${caseProduct.id}/claim-free`, {
    method: 'POST',
    token: user.token,
    idempotencyKey: idem('claim-free-case'),
    body: {}
  })
  assert(claim.payload.entitlementId, 'The free case claim did not create an entitlement.')

  const ownedCases = await request('/v1/me/cases', { token: user.token })
  const owned = ownedCases.payload.items.find((item) => item.caseId === caseProduct.caseId)
  assert(owned, 'The claimed case is missing from the user entitlement list.')

  const descriptor = await request(
    `/v1/me/cases/${encodeURIComponent(caseProduct.caseId)}/package?version=${encodeURIComponent(caseProduct.version)}`,
    { token: user.token }
  )
  const artifact = descriptor.payload.case?.metadata?.casePackageArtifact
  assert(artifact, 'The entitled case has no signed package descriptor.')
  assert(artifact.sha256, 'The case package has no SHA-256.')
  assert(artifact.signatureBase64, 'The case package has no signature.')
  const publicKey = publicKeyFromEnvironment()
  assert(
    verifyArtifact(artifact, caseProduct.caseId, caseProduct.version, publicKey),
    'The case package signature is invalid.'
  )

  const capability = await request(
    `/v1/me/cases/${encodeURIComponent(caseProduct.caseId)}/package-capability?version=${encodeURIComponent(caseProduct.version)}`,
    { method: 'POST', token: user.token, body: {}, idempotencyKey: idem('case-capability') }
  )
  assert(capability.payload.token, 'The case download capability was not issued.')
  assert(
    capability.payload.headerName === 'x-soma-case-download-capability',
    'The case capability uses an unexpected header.'
  )

  const packageResponse = await fetch(artifact.url, {
    headers: {
      accept: 'application/zip, application/octet-stream',
      authorization: `Bearer ${user.token}`,
      'x-soma-case-download-capability': capability.payload.token,
      'user-agent': 'Soma-Production-Transaction-Rehearsal/1.0'
    },
    signal: AbortSignal.timeout(180_000)
  })
  const packageBytes = Buffer.from(await packageResponse.arrayBuffer())
  assert(
    packageResponse.status === 200,
    `Case package download returned ${packageResponse.status}.`
  )
  assert(packageBytes.length === artifact.bytes, 'The downloaded case package size is incorrect.')
  assert(sha256(packageBytes) === artifact.sha256, 'The downloaded case package hash is incorrect.')
  assert(packageBytes.subarray(0, 2).toString('ascii') === 'PK', 'The case package is not a ZIP.')

  const consumedResponse = await fetch(artifact.url, {
    headers: {
      accept: 'application/zip, application/octet-stream',
      authorization: `Bearer ${user.token}`,
      'x-soma-case-download-capability': capability.payload.token,
      'user-agent': 'Soma-Production-Transaction-Rehearsal/1.0'
    },
    signal: AbortSignal.timeout(30_000)
  })
  assert(consumedResponse.status === 404, 'A consumed case download capability remained reusable.')

  result.checks.freeCase = {
    productId: caseProduct.id,
    caseId: caseProduct.caseId,
    version: caseProduct.version,
    entitlementId: claim.payload.entitlementId,
    alreadyClaimed: claim.payload.alreadyClaimed === true,
    signingKeyId: artifact.signingKeyId,
    signatureVerified: true,
    bytes: packageBytes.length,
    sha256: artifact.sha256,
    capabilityExpiresAt: capability.payload.expiresAt,
    capabilityConsumedOnce: true
  }

  result.balance = {
    start: startBalance.payload.availableBalance,
    afterModelCall: afterCallBalance.payload.availableBalance
  }
} catch (error) {
  result.error = {
    message: error.message,
    status: error.status ?? null,
    code: error.payload?.error?.code ?? null
  }
  process.exitCode = 1
} finally {
  result.cleanup.userDeleted = await deleteUser()
  await pool.end()
  result.finishedAt = new Date().toISOString()
  console.log(JSON.stringify(result, null, 2))
}

import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import pg from 'pg'

const { Pool } = pg
const BASE_URL = process.env.SOMA_OPS_INTERNAL_URL ?? 'http://127.0.0.1:8088'
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const rehearsalId = randomUUID()
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
const result = {
  rehearsalId,
  startedAt: new Date().toISOString(),
  checks: {},
  cleanup: {}
}

let adminToken = null
let inviter = null
let invitee = null
let inviteId = null
let instantCampaignId = null
let manualCampaignId = null

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const idem = (name) => `growth-rehearsal-${rehearsalId}-${name}-${randomBytes(4).toString('hex')}`

const base32Decode = (value) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const normalized = value.toUpperCase().replace(/=+$/g, '')
  let bits = 0
  let buffer = 0
  const bytes = []
  for (const character of normalized) {
    const index = alphabet.indexOf(character)
    if (index < 0) throw new Error('The production MFA secret is not valid base32.')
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

const request = async (
  path,
  { method = 'GET', token, body, idempotencyKey, expectedStatus } = {}
) => {
  const headers = {
    accept: 'application/json',
    'user-agent': 'Soma-Production-Growth-Rehearsal/1.0'
  }
  if (token) headers.authorization = `Bearer ${token}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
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
  return payload
}

const expectApiError = async (fn, expectedStatus, expectedCode) => {
  try {
    await fn()
  } catch (error) {
    assert(
      error.status === expectedStatus,
      `Expected HTTP ${expectedStatus}, received ${error.status}`
    )
    const code = error.payload?.error?.code
    assert(code === expectedCode, `Expected error ${expectedCode}, received ${code}`)
    return code
  }
  throw new Error(`Expected ${expectedStatus} ${expectedCode}, but the request succeeded.`)
}

const maskPhone = (phone) => `${phone.slice(0, 4)}***${phone.slice(-4)}`

const createQaUser = async (label) => {
  const rawPhone = `199${Math.floor(Math.random() * 100_000_000)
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
        deviceKey: `growth-rehearsal-${label}-${rehearsalId}`,
        platform: 'windows',
        appVersion: '1.0.0-rehearsal'
      }
    }
  })
  assert(login?.token, `${label} did not receive a production session.`)
  assert(login.user?.id, `${label} did not return a user id.`)
  return {
    label,
    phone: normalizedPhone,
    maskedPhone: maskPhone(normalizedPhone),
    token: login.token,
    userId: login.user.id,
    isNewUser: login.isNewUser === true
  }
}

const balance = async (token) => {
  const value = await request('/v1/me/balance', { token })
  return Number(value.availableBalance)
}

const ledger = async (token) => {
  const value = await request('/v1/me/ledger?limit=100&offset=0', { token })
  return value.items
}

const deleteUser = async (user) => {
  if (!user) return false
  try {
    await request('/v1/me/delete', {
      method: 'POST',
      token: user.token,
      body: { confirmation: 'DELETE_MY_SOMA_ACCOUNT' },
      idempotencyKey: idem(`delete-${user.label}`)
    })
    return true
  } catch {
    return false
  }
}

try {
  assert(process.env.ADMIN_EMAIL, 'ADMIN_EMAIL is required.')
  assert(process.env.ADMIN_PASSWORD, 'ADMIN_PASSWORD is required.')
  assert(process.env.TOTP_SECRET, 'TOTP_SECRET is required.')
  assert(process.env.OTP_PEPPER, 'OTP_PEPPER is required.')

  const login = await request('/v1/admin/auth/login', {
    method: 'POST',
    body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }
  })
  assert(
    login.mfaRequired === true && login.challengeToken,
    'Administrator MFA challenge was not issued.'
  )
  const mfa = await request('/v1/admin/auth/mfa/verify', {
    method: 'POST',
    body: { challengeToken: login.challengeToken, code: totp(process.env.TOTP_SECRET.trim()) }
  })
  assert(mfa.token, 'Administrator MFA verification did not issue a session.')
  adminToken = mfa.token
  result.checks.adminMfa = true

  inviter = await createQaUser('inviter')
  assert(inviter.isNewUser, 'Rehearsal inviter was not created as a new account.')
  const inviteCode = `QAGROW-${stamp.slice(-8)}-${randomBytes(2).toString('hex').toUpperCase()}`
  const invite = await request('/v1/admin/invite-codes', {
    method: 'POST',
    token: adminToken,
    idempotencyKey: idem('invite-create'),
    body: {
      code: inviteCode,
      inviterUserId: inviter.userId,
      isActive: true,
      maxRedemptions: 2,
      newUserOnly: true,
      minAccountAgeDays: 0,
      maxRedemptionsPerInviter: 2,
      stackableWithCampaigns: true,
      inviteeRewardPoints: 100,
      inviterRewardPoints: 200,
      metadata: { purpose: 'production-rehearsal', rehearsalId }
    }
  })
  inviteId = invite.invite.id

  // This invite is new-user-only. The guest must be created after the invite
  // code exists, matching the real acquisition flow.
  invitee = await createQaUser('invitee')
  assert(invitee.isNewUser, 'Rehearsal invitee was not created as a new account.')
  result.users = {
    inviter: { id: inviter.userId, phone: inviter.maskedPhone },
    invitee: { id: invitee.userId, phone: invitee.maskedPhone }
  }

  const inviteeStart = await balance(invitee.token)
  const inviterStart = await balance(inviter.token)
  const redemption = await request('/v1/invites/redeem', {
    method: 'POST',
    token: invitee.token,
    idempotencyKey: idem('invite-redeem'),
    body: { code: inviteCode }
  })
  assert(redemption?.redemptionId, 'Invite redemption was not recorded.')
  assert(redemption.replayed === false, 'A fresh invite redemption was marked as replayed.')
  const afterInviteInvitee = await balance(invitee.token)
  const afterInviteInviter = await balance(inviter.token)
  assert(afterInviteInvitee - inviteeStart === 100, 'Invitee reward was not credited exactly once.')
  assert(afterInviteInviter - inviterStart === 200, 'Inviter reward was not credited exactly once.')
  const duplicateInviteCode = await expectApiError(
    () =>
      request('/v1/invites/redeem', {
        method: 'POST',
        token: invitee.token,
        idempotencyKey: idem('invite-redeem-duplicate'),
        body: { code: inviteCode }
      }),
    409,
    'invite_already_redeemed'
  )
  result.checks.invite = {
    code: inviteCode,
    inviteeReward: 100,
    inviterReward: 200,
    duplicateRejected: duplicateInviteCode
  }

  const endsAt = new Date(Date.now() + 20 * 60_000).toISOString()
  const startsAt = new Date(Date.now() - 60_000).toISOString()
  const instant = await request('/v1/admin/campaigns', {
    method: 'POST',
    token: adminToken,
    idempotencyKey: idem('instant-create'),
    body: {
      code: `QAGROW-${stamp.slice(-8)}-INSTANT`,
      name: 'Soma QA 增长演练 · 即时奖励',
      description: 'Production-only rehearsal; ended immediately after verification.',
      status: 'active',
      participationMode: 'instant',
      evidenceRequired: false,
      taskInstructions: '',
      maxSubmissionsPerUser: 1,
      startsAt,
      endsAt,
      rewardPoints: 50,
      perUserLimit: 1,
      priority: -1000,
      maxTotalClaims: 1,
      stackableWithInvites: true,
      totalBudgetPoints: 50,
      metadata: { purpose: 'production-rehearsal', rehearsalId }
    }
  })
  instantCampaignId = instant.campaign.id
  const instantClaimKey = idem('instant-claim')
  const instantClaim = await request(`/v1/campaigns/${instantCampaignId}/claim`, {
    method: 'POST',
    token: invitee.token,
    idempotencyKey: instantClaimKey,
    body: {}
  })
  assert(instantClaim.pointsGranted === 50, 'Instant campaign did not grant the configured points.')
  const replay = await request(`/v1/campaigns/${instantCampaignId}/claim`, {
    method: 'POST',
    token: invitee.token,
    idempotencyKey: instantClaimKey,
    body: {}
  })
  assert(replay.replayed === true, 'Idempotent instant claim was not replayed.')
  const duplicateClaimCode = await expectApiError(
    () =>
      request(`/v1/campaigns/${instantCampaignId}/claim`, {
        method: 'POST',
        token: invitee.token,
        idempotencyKey: idem('instant-claim-duplicate'),
        body: {}
      }),
    409,
    'campaign_claim_limit_reached'
  )
  const afterInstant = await balance(invitee.token)
  assert(afterInstant - afterInviteInvitee === 50, 'Instant campaign balance delta is incorrect.')
  result.checks.instantCampaign = {
    id: instantCampaignId,
    pointsGranted: 50,
    idempotentReplay: true,
    duplicateRejected: duplicateClaimCode
  }

  const manual = await request('/v1/admin/campaigns', {
    method: 'POST',
    token: adminToken,
    idempotencyKey: idem('manual-create'),
    body: {
      code: `QAGROW-${stamp.slice(-8)}-REVIEW`,
      name: 'Soma QA 增长演练 · 人工审核',
      description: 'Production-only rehearsal; ended immediately after verification.',
      status: 'active',
      participationMode: 'manual_review',
      evidenceRequired: true,
      taskInstructions: 'Submit a unique proof link for rehearsal verification.',
      maxSubmissionsPerUser: 2,
      startsAt,
      endsAt,
      rewardPoints: 75,
      perUserLimit: 1,
      priority: -1001,
      maxTotalClaims: 1,
      stackableWithInvites: true,
      totalBudgetPoints: 75,
      metadata: { purpose: 'production-rehearsal', rehearsalId }
    }
  })
  manualCampaignId = manual.campaign.id
  const submit = (suffix) =>
    request(`/v1/campaigns/${manualCampaignId}/submissions`, {
      method: 'POST',
      token: invitee.token,
      idempotencyKey: idem(`manual-submit-${suffix}`),
      body: {
        evidenceText: `Production growth rehearsal ${rehearsalId} evidence ${suffix}`,
        proofUrl: `https://example.com/soma-growth-rehearsal/${rehearsalId}/${suffix}`
      }
    })

  const firstSubmission = await submit('first')
  const firstSubmissionId = firstSubmission.submission.id
  assert(
    firstSubmission.submission.status === 'pending',
    'Manual submission did not enter pending review.'
  )
  const pendingCode = await expectApiError(
    () => submit('second'),
    409,
    'campaign_submission_pending'
  )
  const pendingList = await request(
    `/v1/admin/growth/submissions?status=pending&campaignId=${manualCampaignId}&limit=10&offset=0`,
    { token: adminToken }
  )
  const pendingItem = pendingList.items.find((item) => item.id === firstSubmissionId)
  assert(pendingItem, 'The pending submission was not visible to the operator.')

  const approval = await request(`/v1/admin/growth/submissions/${firstSubmissionId}/approve`, {
    method: 'POST',
    token: adminToken,
    idempotencyKey: idem('manual-approve'),
    body: { note: 'Production rehearsal approval.' }
  })
  assert(approval.pointsGranted === 75, 'Approval did not grant the configured points.')
  const afterApproval = await balance(invitee.token)
  assert(afterApproval - afterInstant === 75, 'Approved manual reward balance delta is incorrect.')
  const approvalStats = await request('/v1/admin/growth-stats?bucket=day', { token: adminToken })
  assert(
    approvalStats.summary.approvedSubmissions >= 1,
    'Growth statistics do not include the approval while it is active.'
  )
  assert(
    approvalStats.summary.campaignClaims >= 1,
    'Growth statistics do not include the approved campaign claim.'
  )

  const secondSubmission = await submit('second')
  assert(
    secondSubmission.submission.status === 'pending',
    'A second submission was not accepted after review.'
  )
  const rejection = await request(
    `/v1/admin/growth/submissions/${secondSubmission.submission.id}/reject`,
    {
      method: 'POST',
      token: adminToken,
      idempotencyKey: idem('manual-reject'),
      body: { reason: 'Production rehearsal rejection path.' }
    }
  )
  assert(rejection.submission.status === 'rejected', 'Manual rejection did not persist.')
  const afterRejection = await balance(invitee.token)
  assert(afterRejection === afterApproval, 'Rejection changed the balance.')

  const revocation = await request(`/v1/admin/growth/submissions/${firstSubmissionId}/revoke`, {
    method: 'POST',
    token: adminToken,
    idempotencyKey: idem('manual-revoke'),
    body: { reason: 'Production rehearsal revocation path.' }
  })
  assert(revocation.recoveredPoints === 75, 'Revocation recovered an unexpected number of points.')
  const afterRevocation = await balance(invitee.token)
  assert(afterRevocation - afterRejection === -75, 'Revocation balance delta is incorrect.')

  const ledgerItems = await ledger(invitee.token)
  const entryTypes = new Set(ledgerItems.map((item) => item.entryType))
  for (const entryType of ['invitee_reward', 'campaign_reward', 'refund_reversal']) {
    assert(entryTypes.has(entryType), `Ledger is missing ${entryType}.`)
  }
  const growthStats = await request('/v1/admin/growth-stats?bucket=day', { token: adminToken })
  assert(growthStats.summary.inviteRedemptions >= 1, 'Growth statistics do not include the invite.')
  assert(
    growthStats.summary.revokedSubmissions >= 1,
    'Growth statistics do not include the revocation.'
  )

  result.checks.manualCampaign = {
    id: manualCampaignId,
    pendingSubmissionBlocked: pendingCode,
    operatorQueueVisible: true,
    riskScore: pendingItem.riskScore,
    riskReasons: pendingItem.riskReasons,
    approved: 75,
    rejected: secondSubmission.submission.id,
    revoked: 75
  }
  result.balances = {
    invitee: {
      start: inviteeStart,
      afterInvite: afterInviteInvitee,
      afterInstant: afterInstant,
      afterApproval,
      afterRejection,
      afterRevocation
    },
    inviter: { start: inviterStart, afterInvite: afterInviteInviter }
  }
  result.ledgerEntryTypes = [...entryTypes].sort()
  result.approvalGrowthSummary = approvalStats.summary
  result.growthSummary = growthStats.summary
} catch (error) {
  result.error = {
    message: error.message,
    status: error.status ?? null,
    code: error.payload?.error?.code ?? null
  }
  process.exitCode = 1
} finally {
  if (adminToken) {
    if (instantCampaignId) {
      try {
        await request(`/v1/admin/campaigns/${instantCampaignId}`, {
          method: 'DELETE',
          token: adminToken,
          idempotencyKey: idem('instant-end')
        })
        result.cleanup.instantCampaignEnded = true
      } catch {
        result.cleanup.instantCampaignEnded = false
      }
    }
    if (manualCampaignId) {
      try {
        await request(`/v1/admin/campaigns/${manualCampaignId}`, {
          method: 'DELETE',
          token: adminToken,
          idempotencyKey: idem('manual-end')
        })
        result.cleanup.manualCampaignEnded = true
      } catch {
        result.cleanup.manualCampaignEnded = false
      }
    }
    if (inviteId) {
      try {
        await request(`/v1/admin/invite-codes/${inviteId}`, {
          method: 'DELETE',
          token: adminToken,
          idempotencyKey: idem('invite-disable')
        })
        result.cleanup.inviteDeactivated = true
      } catch {
        result.cleanup.inviteDeactivated = false
      }
    }
  }

  result.cleanup.inviteeDeleted = await deleteUser(invitee)
  result.cleanup.inviterDeleted = await deleteUser(inviter)

  if (adminToken) {
    try {
      await request('/v1/admin/auth/logout', {
        method: 'POST',
        token: adminToken,
        idempotencyKey: idem('admin-logout')
      })
      result.cleanup.adminLoggedOut = true
    } catch {
      result.cleanup.adminLoggedOut = false
    }
  }
  await pool.end()
  result.finishedAt = new Date().toISOString()
  console.log(JSON.stringify(result, null, 2))
}

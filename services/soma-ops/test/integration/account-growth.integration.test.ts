import { randomInt, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { createPool } from '../../src/db/pool.js'
import { runMigrations, runSeedFiles } from '../../src/db/migrate.js'
import { UnconfiguredPaymentProvider } from '../../src/providers/payment.js'
import { UnconfiguredSmsSender } from '../../src/providers/sms.js'
import {
  bearer,
  createTestConfig,
  insertAdminSession,
  insertTestAdmin,
  insertTestUser,
  insertUserSession,
  resetDatabase
} from '../support/test-app.js'

const config = createTestConfig()
const adminEmail = 'growth-admin@soma.test'
const adminPassword = 'growth-admin-password-123'

let pool: pg.Pool
let app: FastifyInstance
let adminToken: string

const adminHeaders = (): Record<string, string> => ({
  ...bearer(adminToken),
  'idempotency-key': randomUUID()
})

const uniquePhone = (): string =>
  `+8614${Array.from({ length: 9 }, () => randomInt(0, 10)).join('')}`

async function createUserWithSession(
  options: { createdAt?: Date; balance?: bigint } = {}
): Promise<{
  userId: string
  token: string
}> {
  const userId = await insertTestUser(pool, { phone: uniquePhone(), ...options })
  const token = await insertUserSession(pool, userId)
  return { userId, token }
}

async function balanceOf(userId: string): Promise<bigint> {
  const result = await pool.query<{ balance: string }>(
    'SELECT balance FROM credit_accounts WHERE user_id = $1',
    [userId]
  )
  return BigInt(result.rows[0]?.balance ?? '0')
}

beforeAll(async () => {
  pool = createPool(config)
  await resetDatabase(pool)
  await runMigrations(pool, resolve(process.cwd(), 'migrations'))
  await runSeedFiles(pool, resolve(process.cwd(), 'seeds'))
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  })
  const adminId = await insertTestAdmin(pool, {
    email: adminEmail,
    password: adminPassword,
    role: 'super_admin'
  })
  adminToken = await insertAdminSession(pool, adminId)
})

afterAll(async () => {
  if (app) await app.close()
  if (pool) await pool.end()
})

describe('Soma account growth operations', () => {
  it('uses the operator-configured daily sign reward and never duplicates a same-day grant', async () => {
    const user = await createUserWithSession()

    const defaultStatus = await app.inject({
      method: 'GET',
      url: '/v1/me/daily-sign/status',
      headers: bearer(user.token)
    })
    expect(defaultStatus.statusCode, defaultStatus.body).toBe(200)
    expect(defaultStatus.json().status).toMatchObject({
      enabled: true,
      rewardPoints: 100,
      timezone: 'Asia/Shanghai',
      signedToday: false,
      totalSignDays: 0
    })

    const disabledConfig = await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings/daily_sign',
      headers: adminHeaders(),
      payload: {
        value: { enabled: false, rewardPoints: 321, timezone: 'Asia/Shanghai' },
        description: 'Integration daily sign disabled'
      }
    })
    expect(disabledConfig.statusCode, disabledConfig.body).toBe(200)

    const disabled = await app.inject({
      method: 'POST',
      url: '/v1/me/daily-sign',
      headers: { ...bearer(user.token), 'idempotency-key': randomUUID() },
      payload: {}
    })
    expect(disabled.statusCode).toBe(409)
    expect(disabled.json().error.code).toBe('daily_sign_disabled')

    const configured = await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings/daily_sign',
      headers: adminHeaders(),
      payload: {
        value: { enabled: true, rewardPoints: 321, timezone: 'Asia/Shanghai' },
        description: 'Integration daily sign'
      }
    })
    expect(configured.statusCode, configured.body).toBe(200)
    expect(configured.json().setting.value).toEqual({
      enabled: true,
      rewardPoints: 321,
      timezone: 'Asia/Shanghai'
    })

    const status = await app.inject({
      method: 'GET',
      url: '/v1/me/daily-sign/status',
      headers: bearer(user.token)
    })
    expect(status.statusCode, status.body).toBe(200)
    expect(status.json().status).toMatchObject({
      enabled: true,
      rewardPoints: 321,
      timezone: 'Asia/Shanghai',
      signedToday: false,
      totalSignDays: 0
    })

    const claimed = await app.inject({
      method: 'POST',
      url: '/v1/me/daily-sign',
      headers: { ...bearer(user.token), 'idempotency-key': randomUUID() },
      payload: {}
    })
    expect(claimed.statusCode, claimed.body).toBe(201)
    expect(claimed.json()).toMatchObject({
      pointsGranted: 321,
      alreadySigned: false,
      status: { signedToday: true, totalSignDays: 1, rewardPoints: 321 }
    })
    expect(await balanceOf(user.userId)).toBe(321n)

    const ledger = await pool.query<{ entry_type: string; amount: string }>(
      'SELECT entry_type, amount FROM credit_ledger WHERE user_id = $1',
      [user.userId]
    )
    expect(ledger.rows).toEqual([{ entry_type: 'daily_sign_reward', amount: '321' }])

    const repeated = await app.inject({
      method: 'POST',
      url: '/v1/me/daily-sign',
      headers: { ...bearer(user.token), 'idempotency-key': randomUUID() },
      payload: {}
    })
    expect(repeated.statusCode, repeated.body).toBe(200)
    expect(repeated.json()).toMatchObject({
      pointsGranted: 0,
      alreadySigned: true,
      status: { signedToday: true, totalSignDays: 1 }
    })
    expect(await balanceOf(user.userId)).toBe(321n)
  })

  it('credits redemption codes from the database row and rejects client-supplied amounts', async () => {
    const user = await createUserWithSession()
    const otherUser = await createUserWithSession()
    const thirdUser = await createUserWithSession()
    const code = `GROWTH_${randomUUID().slice(0, 8).toUpperCase()}`

    const created = await app.inject({
      method: 'POST',
      url: '/v1/admin/redemption-codes',
      headers: adminHeaders(),
      payload: {
        code,
        name: 'Integration redemption code',
        rewardPoints: 777,
        perUserLimit: 1,
        maxRedemptions: 2
      }
    })
    expect(created.statusCode, created.body).toBe(201)
    expect(created.json().redemptionCode).toMatchObject({
      code,
      rewardPoints: 777,
      perUserLimit: 1,
      maxRedemptions: 2
    })

    const tampered = await app.inject({
      method: 'POST',
      url: '/v1/redemption-codes/redeem',
      headers: { ...bearer(user.token), 'idempotency-key': randomUUID() },
      payload: { code, rewardPoints: 999_999 }
    })
    expect(tampered.statusCode).toBe(400)
    expect(await balanceOf(user.userId)).toBe(0n)

    const redeemed = await app.inject({
      method: 'POST',
      url: '/v1/redemption-codes/redeem',
      headers: { ...bearer(user.token), 'idempotency-key': randomUUID() },
      payload: { code: code.toLowerCase() }
    })
    expect(redeemed.statusCode, redeemed.body).toBe(201)
    expect(redeemed.json()).toMatchObject({ code, pointsGranted: 777, balance: 777 })
    expect(await balanceOf(user.userId)).toBe(777n)

    const repeated = await app.inject({
      method: 'POST',
      url: '/v1/redemption-codes/redeem',
      headers: { ...bearer(user.token), 'idempotency-key': randomUUID() },
      payload: { code }
    })
    expect(repeated.statusCode).toBe(409)
    expect(repeated.json().error.code).toBe('redemption_code_already_redeemed')

    const otherRedemption = await app.inject({
      method: 'POST',
      url: '/v1/redemption-codes/redeem',
      headers: { ...bearer(otherUser.token), 'idempotency-key': randomUUID() },
      payload: { code }
    })
    expect(otherRedemption.statusCode, otherRedemption.body).toBe(201)
    expect(await balanceOf(otherUser.userId)).toBe(777n)

    const exhausted = await app.inject({
      method: 'POST',
      url: '/v1/redemption-codes/redeem',
      headers: { ...bearer(thirdUser.token), 'idempotency-key': randomUUID() },
      payload: { code }
    })
    expect(exhausted.statusCode).toBe(409)
    expect(exhausted.json().error.code).toBe('redemption_code_limit_reached')
    expect(await balanceOf(user.userId)).toBe(777n)
    expect(await balanceOf(thirdUser.userId)).toBe(0n)
  })

  it('delivers announcements by audience and records user dismissals', async () => {
    const establishedUser = await createUserWithSession({
      createdAt: new Date(Date.now() - 30 * 86_400_000)
    })
    const newUser = await createUserWithSession()
    const authenticatedTitle = `Authenticated ${randomUUID().slice(0, 8)}`
    const newUserTitle = `New users ${randomUUID().slice(0, 8)}`

    const authenticatedAnnouncement = await app.inject({
      method: 'POST',
      url: '/v1/admin/announcements',
      headers: adminHeaders(),
      payload: {
        title: authenticatedTitle,
        message: 'Visible to every signed-in user.',
        audience: 'authenticated',
        dismissible: true
      }
    })
    expect(authenticatedAnnouncement.statusCode, authenticatedAnnouncement.body).toBe(201)
    const newUserAnnouncement = await app.inject({
      method: 'POST',
      url: '/v1/admin/announcements',
      headers: adminHeaders(),
      payload: {
        title: newUserTitle,
        message: 'Visible only during the configured new-user window.',
        audience: 'new_users',
        newUserWindowDays: 7
      }
    })
    expect(newUserAnnouncement.statusCode, newUserAnnouncement.body).toBe(201)

    const establishedList = await app.inject({
      method: 'GET',
      url: '/v1/announcements',
      headers: bearer(establishedUser.token)
    })
    expect(establishedList.statusCode, establishedList.body).toBe(200)
    const establishedTitles = establishedList
      .json()
      .items.map((item: { title: string }) => item.title)
    expect(establishedTitles).toContain(authenticatedTitle)
    expect(establishedTitles).not.toContain(newUserTitle)

    const establishedVersion = await app.inject({
      method: 'GET',
      url: '/v1/announcements/version',
      headers: bearer(establishedUser.token)
    })
    expect(establishedVersion.statusCode, establishedVersion.body).toBe(200)
    expect(establishedVersion.json().version).toEqual(expect.any(String))

    const newUserList = await app.inject({
      method: 'GET',
      url: '/v1/announcements',
      headers: bearer(newUser.token)
    })
    expect(newUserList.statusCode, newUserList.body).toBe(200)
    expect(
      newUserList.json().items.some((item: { title: string }) => item.title === newUserTitle)
    ).toBe(true)

    const newUserVersion = await app.inject({
      method: 'GET',
      url: '/v1/announcements/version',
      headers: bearer(newUser.token)
    })
    expect(newUserVersion.statusCode, newUserVersion.body).toBe(200)
    expect(newUserVersion.json().version).not.toBe(establishedVersion.json().version)

    const announcementId = authenticatedAnnouncement.json().announcement.id as string
    const dismissed = await app.inject({
      method: 'POST',
      url: `/v1/announcements/${announcementId}/dismiss`,
      headers: bearer(establishedUser.token),
      payload: {}
    })
    expect(dismissed.statusCode, dismissed.body).toBe(200)
    expect(dismissed.json()).toMatchObject({ dismissed: true })

    const versionAfterDismiss = await app.inject({
      method: 'GET',
      url: '/v1/announcements/version',
      headers: bearer(establishedUser.token)
    })
    expect(versionAfterDismiss.statusCode, versionAfterDismiss.body).toBe(200)
    expect(versionAfterDismiss.json().version).not.toBe(establishedVersion.json().version)

    const afterDismiss = await app.inject({
      method: 'GET',
      url: '/v1/announcements',
      headers: bearer(establishedUser.token)
    })
    expect(
      afterDismiss.json().items.find((item: { id: string }) => item.id === announcementId)
    ).toMatchObject({ dismissed: true })
  })

  it('persists operator-selected campaign categories for the desktop activity center', async () => {
    const code = `CATEGORY_${randomUUID().slice(0, 8).toUpperCase()}`
    const created = await app.inject({
      method: 'POST',
      url: '/v1/admin/campaigns',
      headers: adminHeaders(),
      payload: {
        code,
        name: 'Category integration campaign',
        status: 'active',
        category: 'likes',
        participationMode: 'instant',
        startsAt: new Date(Date.now() - 3_600_000).toISOString(),
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 180,
        perUserLimit: 1,
        rules: {}
      }
    })
    expect(created.statusCode, created.body).toBe(201)
    expect(created.json().campaign.category).toBe('likes')

    const catalog = await app.inject({ method: 'GET', url: '/v1/catalog/campaigns' })
    expect(catalog.statusCode, catalog.body).toBe(200)
    expect(catalog.json().items.find((item: { code: string }) => item.code === code)).toMatchObject(
      { category: 'likes', rewardPoints: 180 }
    )
  })

  it('selects the share reward tier from the reviewed like count and never trusts a submitted amount', async () => {
    const code = `SHARE_${randomUUID().slice(0, 8).toUpperCase()}`
    const now = Date.now()
    const baseCampaign = {
      code,
      name: 'Tiered share integration campaign',
      description: 'Share reward integration test.',
      status: 'active',
      category: 'share',
      participationMode: 'manual_review',
      evidenceRequired: true,
      startsAt: new Date(now - 3_600_000).toISOString(),
      endsAt: new Date(now + 86_400_000).toISOString(),
      rewardPoints: 5000,
      perUserLimit: 1,
      maxSubmissionsPerUser: 3,
      rules: {
        rewardTiers: [
          { minLikes: 0, points: 5000 },
          { minLikes: 10, points: 10000 },
          { minLikes: 20, points: 20000 }
        ]
      }
    }

    const budgetRejected = await app.inject({
      method: 'POST',
      url: '/v1/admin/campaigns',
      headers: adminHeaders(),
      payload: { ...baseCampaign, totalBudgetPoints: 10_000 }
    })
    expect(budgetRejected.statusCode).toBe(400)
    expect(budgetRejected.json().error.code).toBe('campaign_budget_too_low')

    const created = await app.inject({
      method: 'POST',
      url: '/v1/admin/campaigns',
      headers: adminHeaders(),
      payload: { ...baseCampaign, totalBudgetPoints: 100_000 }
    })
    expect(created.statusCode, created.body).toBe(201)
    const campaignId = created.json().campaign.id as string
    expect(created.json().campaign.rewardTiers).toEqual([
      { minLikes: 0, points: 5000 },
      { minLikes: 10, points: 10000 },
      { minLikes: 20, points: 20000 }
    ])

    const catalog = await app.inject({ method: 'GET', url: '/v1/catalog/campaigns' })
    expect(catalog.statusCode, catalog.body).toBe(200)
    expect(
      catalog.json().items.find((item: { id: string }) => item.id === campaignId)
    ).toMatchObject({
      category: 'share',
      rewardTiers: [
        { minLikes: 0, points: 5000 },
        { minLikes: 10, points: 10000 },
        { minLikes: 20, points: 20000 }
      ]
    })

    const submit = async (token: string): Promise<string> => {
      const response = await app.inject({
        method: 'POST',
        url: `/v1/campaigns/${campaignId}/submissions`,
        headers: { ...bearer(token), 'idempotency-key': randomUUID() },
        payload: {
          evidenceText: 'Published a public Soma research post with a public proof URL.',
          proofUrl: `https://example.com/soma-share/${randomUUID()}`
        }
      })
      expect(response.statusCode, response.body).toBe(201)
      return response.json().submission.id as string
    }

    const tenLikeUser = await createUserWithSession()
    const tenLikeSubmissionId = await submit(tenLikeUser.token)
    const missingLikes = await app.inject({
      method: 'POST',
      url: `/v1/admin/growth/submissions/${tenLikeSubmissionId}/approve`,
      headers: adminHeaders(),
      payload: {}
    })
    expect(missingLikes.statusCode).toBe(400)
    expect(missingLikes.json().error.code).toBe('campaign_like_count_required')
    expect(await balanceOf(tenLikeUser.userId)).toBe(0n)

    const tenLikes = await app.inject({
      method: 'POST',
      url: `/v1/admin/growth/submissions/${tenLikeSubmissionId}/approve`,
      headers: adminHeaders(),
      payload: { likeCount: 10 }
    })
    expect(tenLikes.statusCode, tenLikes.body).toBe(200)
    expect(tenLikes.json()).toMatchObject({
      pointsGranted: 10000,
      submission: { likeCount: 10, rewardPoints: 10000, tierMinLikes: 10 }
    })
    expect(await balanceOf(tenLikeUser.userId)).toBe(10_000n)

    const repeatedApproval = await app.inject({
      method: 'POST',
      url: `/v1/admin/growth/submissions/${tenLikeSubmissionId}/approve`,
      headers: adminHeaders(),
      payload: { likeCount: 20 }
    })
    expect(repeatedApproval.statusCode).toBe(409)
    expect(await balanceOf(tenLikeUser.userId)).toBe(10_000n)

    const twentyLikeUser = await createUserWithSession()
    const twentyLikeSubmissionId = await submit(twentyLikeUser.token)
    const twentyLikes = await app.inject({
      method: 'POST',
      url: `/v1/admin/growth/submissions/${twentyLikeSubmissionId}/approve`,
      headers: adminHeaders(),
      payload: { likeCount: 25 }
    })
    expect(twentyLikes.statusCode, twentyLikes.body).toBe(200)
    expect(twentyLikes.json()).toMatchObject({
      pointsGranted: 20000,
      submission: { likeCount: 25, rewardPoints: 20000, tierMinLikes: 20 }
    })
    expect(await balanceOf(twentyLikeUser.userId)).toBe(20_000n)

    const zeroLikeUser = await createUserWithSession()
    const zeroLikeSubmissionId = await submit(zeroLikeUser.token)
    const zeroLikes = await app.inject({
      method: 'POST',
      url: `/v1/admin/growth/submissions/${zeroLikeSubmissionId}/approve`,
      headers: adminHeaders(),
      payload: { likeCount: 0 }
    })
    expect(zeroLikes.statusCode, zeroLikes.body).toBe(200)
    expect(zeroLikes.json()).toMatchObject({
      pointsGranted: 5000,
      submission: { likeCount: 0, rewardPoints: 5000, tierMinLikes: 0 }
    })
    expect(await balanceOf(zeroLikeUser.userId)).toBe(5000n)

    const tamperUser = await createUserWithSession()
    const tampered = await app.inject({
      method: 'POST',
      url: `/v1/campaigns/${campaignId}/submissions`,
      headers: { ...bearer(tamperUser.token), 'idempotency-key': randomUUID() },
      payload: {
        evidenceText: 'Attempt to choose a reward amount from the client.',
        proofUrl: `https://example.com/soma-share/${randomUUID()}`,
        rewardPoints: 999_999
      }
    })
    expect(tampered.statusCode).toBe(400)
    expect(await balanceOf(tamperUser.userId)).toBe(0n)
  })
})

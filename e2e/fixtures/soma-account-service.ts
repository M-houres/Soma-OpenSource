import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'

import type { ElectronApp } from './electron-app'
import type {
  SomaCommerceAnnouncement,
  SomaCommerceCampaign,
  SomaCommerceCampaignSubmission,
  SomaCommerceCreditPackage,
  SomaCommerceLedgerEntry,
  SomaCommerceOrder
} from '../../src/shared/soma-commerce'

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111'
const TOKEN = 'soma-first-run-phone-session'
export const SOMA_ACCOUNT_SERVICE_TOKEN = TOKEN
export const SOMA_ACCOUNT_SERVICE_EXPIRES_AT = '2099-01-01T00:00:00.000Z'
export const SOMA_ACCOUNT_SERVICE_ACCOUNT_ID = ACCOUNT_ID
const CASE_PRODUCT_ID = '22222222-2222-4222-8222-222222222222'

// Matches the real package shipped in resources/cases so the store detail page renders without
// downloading a signed artifact. Visual evidence must never depend on the production account.
const CASE_PRODUCT = {
  id: CASE_PRODUCT_ID,
  sku: 'SOMA-CASE-PUBMED-EVIDENCE-001',
  caseId: 'pubmed-evidence-map-001',
  slug: 'pubmed-evidence-map-001',
  title: 'TP53 结直肠癌跨源文献证据地图',
  summary: '从 PubMed 与公开文献中构建可复核的 TP53 结直肠癌证据地图。',
  description: '一个完整、可复现的文献证据整理案例，包含检索、筛选、证据表与结果导出。',
  accessType: 'free',
  priceCents: 0,
  currency: 'CNY',
  version: '1.0.0',
  isActive: true,
  listingStatus: 'published',
  publishedAt: '2026-10-26T00:00:00.000Z',
  sortOrder: 1,
  metadata: {}
} as const

const readBody = async (request: IncomingMessage): Promise<Record<string, unknown>> => {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.from(chunk))
  if (chunks.length === 0) return {}
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

interface SomaAccountServiceOptions {
  modelKey?: string
  modelDisplayName?: string
  balance?: number
  reservedPoints?: number
  packages?: SomaCommerceCreditPackage[]
  features?: Record<string, boolean>
  campaigns?: SomaCommerceCampaign[]
  announcements?: SomaCommerceAnnouncement[]
  dailySign?: { enabled?: boolean; rewardPoints?: number; timezone?: string }
  invite?: {
    code?: string
    inviteeRewardPoints?: number
    inviterRewardPoints?: number
    redeemableCode?: string
  }
  redemptionCodes?: Array<{ code: string; name: string; points: number }>
}

export const startSomaAccountService = async (
  options: SomaAccountServiceOptions = {}
): Promise<{ origin: string; server: Server }> => {
  const modelKey = options.modelKey ?? 'soma-research-e2e'
  const modelDisplayName = options.modelDisplayName ?? 'Soma Research'
  const reservedPoints = options.reservedPoints ?? 0
  const packages = options.packages ?? []
  const campaigns = structuredClone(options.campaigns ?? [])
  const announcements = structuredClone(options.announcements ?? [])
  const dismissalIds = new Set<string>()
  const campaignSubmissions: SomaCommerceCampaignSubmission[] = []
  const growthEvents: Array<{ eventName: string; channel: string; metadata: unknown }> = []
  const redeemedCodes = new Set<string>()
  const dailySign = {
    enabled: options.dailySign?.enabled ?? false,
    rewardPoints: options.dailySign?.rewardPoints ?? 0,
    timezone: options.dailySign?.timezone ?? 'Asia/Shanghai',
    signedAt: null as string | null,
    totalSignDays: 0
  }
  const invite = {
    code: options.invite?.code ?? 'SOMA-E2E',
    inviteeRewardPoints: options.invite?.inviteeRewardPoints ?? 0,
    inviterRewardPoints: options.invite?.inviterRewardPoints ?? 0,
    redeemableCode: options.invite?.redeemableCode ?? 'SOMA-FRIEND',
    redeemedCount: 0,
    redeemed: false
  }
  const account = {
    id: ACCOUNT_ID,
    phone: '13800138000',
    status: 'active' as const,
    phoneVerifiedAt: '2026-10-26T00:00:00.000Z',
    createdAt: '2026-10-26T00:00:00.000Z',
    balance: options.balance ?? 0,
    balanceUnit: 'SOMA_POINTS' as const
  }
  const orders: SomaCommerceOrder[] = []
  const ledger: SomaCommerceLedgerEntry[] = []
  let sessionValid = true
  const addPoints = (
    points: number,
    entryType: string,
    referenceType: string,
    referenceId: string,
    description: string
  ): void => {
    if (points <= 0) return
    account.balance += points
    ledger.unshift({
      id: randomUUID(),
      entryType,
      amount: points,
      balanceAfter: account.balance,
      description,
      referenceType,
      referenceId,
      createdAt: new Date().toISOString()
    })
  }
  const authorized = (request: IncomingMessage): boolean =>
    sessionValid && request.headers.authorization === `Bearer ${TOKEN}`
  const dailySignStatus = () => ({
    enabled: dailySign.enabled,
    rewardPoints: dailySign.rewardPoints,
    timezone: dailySign.timezone,
    signedToday: dailySign.signedAt !== null,
    signedAt: dailySign.signedAt,
    totalSignDays: dailySign.totalSignDays
  })
  const server = createServer(async (request, response) => {
    response.setHeader('content-type', 'application/json')
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')

    if (url.pathname === '/healthz') {
      response.end(JSON.stringify({ status: 'ok' }))
      return
    }
    if (url.pathname === '/v1/auth/phone/code' && request.method === 'POST') {
      const body = await readBody(request)
      if (typeof body.phone !== 'string' || body.phone.length < 5) {
        response.statusCode = 400
        response.end(
          JSON.stringify({ error: { code: 'invalid_phone', message: 'Invalid phone.' } })
        )
        return
      }
      response.end(JSON.stringify({ accepted: true, expiresInSeconds: 300, resendInSeconds: 0 }))
      return
    }
    if (url.pathname === '/v1/auth/phone/verify' && request.method === 'POST') {
      const body = await readBody(request)
      if (body.code !== '123456') {
        response.statusCode = 401
        response.end(JSON.stringify({ error: { code: 'invalid_code', message: 'Invalid code.' } }))
        return
      }
      sessionValid = true
      response.end(
        JSON.stringify({
          token: TOKEN,
          expiresAt: SOMA_ACCOUNT_SERVICE_EXPIRES_AT,
          user: account,
          isNewUser: true,
          trialPointsGranted: 0
        })
      )
      return
    }
    if (url.pathname === '/v1/auth/session') {
      if (!sessionValid || request.headers.authorization !== `Bearer ${TOKEN}`) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      response.end(JSON.stringify({ user: account }))
      return
    }
    if (url.pathname === '/v1/auth/logout' && request.method === 'POST') {
      if (!sessionValid || request.headers.authorization !== `Bearer ${TOKEN}`) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      sessionValid = false
      response.end(JSON.stringify({ loggedOut: true }))
      return
    }
    if (url.pathname === '/v1/catalog/models') {
      response.end(
        JSON.stringify({
          items: [
            {
              modelKey,
              displayName: modelDisplayName,
              inputPointsPerMillion: 0,
              cachedInputPointsPerMillion: 0,
              outputPointsPerMillion: 0,
              effectiveAt: '2026-10-26T00:00:00.000Z'
            }
          ]
        })
      )
      return
    }
    if (url.pathname === '/v1/config/public') {
      response.end(
        JSON.stringify({
          features: {
            caseStore: true,
            billing: false,
            campaigns: false,
            invitations: false,
            ...options.features
          },
          site: {
            siteName: 'Soma',
            baseUrl: 'https://soma.restin.top',
            downloadUrl: 'https://soma.restin.top/download',
            maintenanceMode: false,
            maintenanceMessage: '',
            allowedPlatforms: ['windows', 'macos', 'linux']
          }
        })
      )
      return
    }
    if (url.pathname === '/v1/catalog/packages') {
      response.end(JSON.stringify({ items: packages }))
      return
    }
    if (url.pathname === '/v1/catalog/campaigns') {
      response.end(JSON.stringify({ items: campaigns }))
      return
    }
    if (url.pathname === '/v1/me/balance') {
      response.end(
        JSON.stringify({
          balance: account.balance,
          reservedPoints,
          availableBalance: account.balance - reservedPoints,
          unit: 'SOMA_POINTS',
          pointsPerYuan: 100,
          currency: 'CNY',
          trial: null
        })
      )
      return
    }
    if (url.pathname === '/v1/me/devices') {
      response.end(
        JSON.stringify({
          items: [
            {
              id: '33333333-3333-4333-8333-333333333333',
              platform: process.platform === 'win32' ? 'windows' : process.platform,
              appVersion: '1.0.0',
              lastSeenAt: '2026-10-30T00:00:00.000Z',
              createdAt: '2026-10-26T00:00:00.000Z',
              activeSessionCount: 1
            }
          ]
        })
      )
      return
    }
    if (url.pathname === '/v1/me/invite-code') {
      response.end(
        JSON.stringify({
          invite: {
            code: invite.code,
            inviteUrl: `https://soma.restin.top/invite/${invite.code}`,
            inviteeRewardPoints: invite.inviteeRewardPoints,
            inviterRewardPoints: invite.inviterRewardPoints,
            startsAt: '2026-10-26T00:00:00.000Z',
            endsAt: null,
            maxRedemptions: null,
            redeemedCount: invite.redeemedCount,
            shareText: '加入 Soma'
          }
        })
      )
      return
    }
    if (url.pathname === '/v1/catalog/cases') {
      // The desktop always reads the public case catalog from operations. The fixture exposes one
      // free, published product backed by the real package in resources/cases.
      response.end(JSON.stringify({ items: [CASE_PRODUCT] }))
      return
    }
    if (url.pathname === '/v1/catalog/cases/' + CASE_PRODUCT.slug) {
      response.end(JSON.stringify({ case: CASE_PRODUCT }))
      return
    }
    if (url.pathname === '/v1/me/ledger') {
      response.end(JSON.stringify({ items: ledger }))
      return
    }
    if (url.pathname === '/v1/me/orders') {
      response.end(JSON.stringify({ items: orders }))
      return
    }
    if (url.pathname === '/v1/me/campaign-submissions') {
      response.end(JSON.stringify({ items: campaignSubmissions }))
      return
    }
    if (url.pathname === '/v1/me/cases' || url.pathname === '/v1/me/usage') {
      response.end(JSON.stringify({ items: [] }))
      return
    }
    if (url.pathname === '/v1/me/daily-sign/status') {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      response.end(JSON.stringify({ status: dailySignStatus() }))
      return
    }
    if (url.pathname === '/v1/me/daily-sign' && request.method === 'POST') {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      if (!dailySign.enabled) {
        response.statusCode = 409
        response.end(
          JSON.stringify({
            error: { code: 'daily_sign_disabled', message: 'Daily check-in is disabled.' }
          })
        )
        return
      }
      if (dailySign.signedAt !== null) {
        response.end(
          JSON.stringify({
            status: dailySignStatus(),
            pointsGranted: 0,
            alreadySigned: true
          })
        )
        return
      }
      const signedAt = new Date().toISOString()
      const signId = randomUUID()
      dailySign.signedAt = signedAt
      dailySign.totalSignDays += 1
      addPoints(
        dailySign.rewardPoints,
        'daily_sign_reward',
        'daily_sign',
        signId,
        'Daily check-in reward'
      )
      response.statusCode = 201
      response.end(
        JSON.stringify({
          status: dailySignStatus(),
          pointsGranted: dailySign.rewardPoints,
          alreadySigned: false
        })
      )
      return
    }
    if (url.pathname === '/v1/announcements') {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      response.end(
        JSON.stringify({
          items: announcements.map((item) => ({
            ...item,
            dismissed: dismissalIds.has(item.id)
          }))
        })
      )
      return
    }
    if (url.pathname.startsWith('/v1/announcements/') && url.pathname.endsWith('/dismiss')) {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      const announcementId = decodeURIComponent(
        url.pathname.slice('/v1/announcements/'.length, -'/dismiss'.length)
      )
      const announcement = announcements.find((item) => item.id === announcementId)
      if (!announcement) {
        response.statusCode = 404
        response.end(
          JSON.stringify({
            error: { code: 'announcement_not_found', message: 'Announcement not found.' }
          })
        )
        return
      }
      dismissalIds.add(announcementId)
      response.end(JSON.stringify({ dismissed: true, alreadyDismissed: false }))
      return
    }
    if (url.pathname === '/v1/invites/redeem' && request.method === 'POST') {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      const body = await readBody(request)
      const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
      if (code !== invite.redeemableCode.toUpperCase()) {
        response.statusCode = 400
        response.end(
          JSON.stringify({
            error: { code: 'invalid_invite_code', message: 'Invite code not found.' }
          })
        )
        return
      }
      if (invite.redeemed) {
        response.statusCode = 409
        response.end(
          JSON.stringify({
            error: { code: 'invite_already_redeemed', message: 'Invite code already redeemed.' }
          })
        )
        return
      }
      invite.redeemed = true
      const redemptionId = randomUUID()
      addPoints(
        invite.inviteeRewardPoints,
        'invite_reward',
        'invite',
        redemptionId,
        'Invite reward'
      )
      response.statusCode = 201
      response.end(
        JSON.stringify({
          redemptionId,
          inviteCode: code,
          inviteeRewardPoints: invite.inviteeRewardPoints,
          inviterRewardPoints: invite.inviterRewardPoints,
          pointsGranted: invite.inviteeRewardPoints
        })
      )
      return
    }
    if (url.pathname === '/v1/redemption-codes/redeem' && request.method === 'POST') {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      const body = await readBody(request)
      const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
      const redemption = options.redemptionCodes?.find(
        (candidate) => candidate.code.toUpperCase() === code
      )
      if (!redemption) {
        response.statusCode = 404
        response.end(
          JSON.stringify({
            error: { code: 'redemption_code_not_found', message: 'Redemption code not found.' }
          })
        )
        return
      }
      if (redeemedCodes.has(code)) {
        response.statusCode = 409
        response.end(
          JSON.stringify({
            error: {
              code: 'redemption_code_already_redeemed',
              message: 'This redemption code has already been used on this account.'
            }
          })
        )
        return
      }
      redeemedCodes.add(code)
      const redemptionId = randomUUID()
      addPoints(
        redemption.points,
        'redemption_code_reward',
        'redemption_code',
        redemptionId,
        `Redemption code: ${redemption.code}`
      )
      response.statusCode = 201
      response.end(
        JSON.stringify({
          redemptionId,
          code: redemption.code,
          name: redemption.name,
          pointsGranted: redemption.points,
          balance: account.balance
        })
      )
      return
    }
    if (url.pathname === '/v1/growth/events' && request.method === 'POST') {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      const body = await readBody(request)
      growthEvents.push({
        eventName: typeof body.eventName === 'string' ? body.eventName : 'unknown',
        channel: typeof body.channel === 'string' ? body.channel : 'unknown',
        metadata: body.metadata ?? {}
      })
      response.end(JSON.stringify({ recorded: true }))
      return
    }
    if (
      url.pathname.startsWith('/v1/campaigns/') &&
      url.pathname.endsWith('/submissions') &&
      request.method === 'POST'
    ) {
      if (!authorized(request)) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      const campaignId = decodeURIComponent(
        url.pathname.slice('/v1/campaigns/'.length, -'/submissions'.length)
      )
      const campaign = campaigns.find((candidate) => candidate.id === campaignId)
      if (!campaign) {
        response.statusCode = 404
        response.end(
          JSON.stringify({ error: { code: 'campaign_not_found', message: 'Campaign not found.' } })
        )
        return
      }
      const body = await readBody(request)
      const now = new Date().toISOString()
      const submissionSequence =
        campaignSubmissions.filter((item) => item.campaignId === campaign.id).length + 1
      const submission: SomaCommerceCampaignSubmission = {
        id: randomUUID(),
        campaignId: campaign.id,
        campaignCode: campaign.code,
        campaignName: campaign.name,
        submissionSequence,
        status: 'pending',
        evidenceText:
          typeof body.evidenceText === 'string' ? body.evidenceText : 'Soma E2E submission',
        proofUrl: typeof body.proofUrl === 'string' ? body.proofUrl : undefined,
        riskScore: 0,
        riskReasons: [],
        reviewNote: null,
        reviewedAt: null,
        hasScreenshot: typeof body.screenshotDataUrl === 'string',
        rewardId: null,
        likeCount: null,
        rewardPoints: 0,
        tierMinLikes: null,
        createdAt: now,
        updatedAt: now
      }
      campaignSubmissions.unshift(submission)
      response.statusCode = 201
      response.end(JSON.stringify({ submission }))
      return
    }
    if (url.pathname === '/__test/state') {
      response.end(
        JSON.stringify({
          account,
          ledger,
          orders,
          campaignSubmissions,
          growthEvents,
          dailySign: dailySignStatus(),
          announcements: announcements.map((item) => ({
            ...item,
            dismissed: dismissalIds.has(item.id)
          })),
          redeemedCodes: [...redeemedCodes]
        })
      )
      return
    }
    if (
      url.pathname.startsWith('/__test/campaign-submissions/') &&
      url.pathname.endsWith('/approve') &&
      request.method === 'POST'
    ) {
      const submissionId = decodeURIComponent(
        url.pathname.slice('/__test/campaign-submissions/'.length, -'/approve'.length)
      )
      const submission = campaignSubmissions.find((item) => item.id === submissionId)
      if (!submission) {
        response.statusCode = 404
        response.end(
          JSON.stringify({
            error: { code: 'submission_not_found', message: 'Submission not found.' }
          })
        )
        return
      }
      const campaign = campaigns.find((item) => item.id === submission.campaignId)
      const body = await readBody(request)
      const likeCount = typeof body.likeCount === 'number' ? Math.max(0, body.likeCount) : 0
      const tier = [...(campaign?.rewardTiers ?? [])]
        .filter((item) => item.minLikes <= likeCount)
        .sort((left, right) => right.minLikes - left.minLikes)[0]
      const points = tier?.points ?? campaign?.rewardPoints ?? 0
      const rewardId = randomUUID()
      submission.status = 'approved'
      submission.reviewedAt = new Date().toISOString()
      submission.updatedAt = submission.reviewedAt
      submission.rewardId = rewardId
      submission.likeCount = likeCount
      submission.rewardPoints = points
      submission.tierMinLikes = tier?.minLikes ?? null
      addPoints(
        points,
        'campaign_reward',
        'campaign_submission',
        submission.id,
        `Campaign reward: ${submission.campaignName}`
      )
      response.end(JSON.stringify({ submission, balance: account.balance }))
      return
    }
    if (url.pathname === '/v1/orders' && request.method === 'POST') {
      if (request.headers.authorization !== `Bearer ${TOKEN}`) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      const body = await readBody(request)
      const item = packages.find(
        (candidate) =>
          candidate.id === body.packageId ||
          candidate.id === (body.package as { id?: unknown } | undefined)?.id
      )
      if (!item) {
        response.statusCode = 404
        response.end(
          JSON.stringify({ error: { code: 'package_not_found', message: 'Package not found.' } })
        )
        return
      }
      const createdAt = new Date()
      const expiresAt = new Date(createdAt.getTime() + 15 * 60_000)
      const order: SomaCommerceOrder = {
        id: randomUUID(),
        orderNo: `SO-E2E-${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
        kind: 'credit_package',
        status: 'payment_created',
        amountCents: item.priceCents,
        currency: 'CNY',
        pointsGranted: 0,
        createdAt: createdAt.toISOString(),
        paidAt: null,
        payPayload: {
          type: 'wechat_native_qr',
          codeUrl: 'weixin://wxpay/bizpayurl?pr=soma-e2e-payment',
          expiresAt: expiresAt.toISOString()
        },
        metadata: {
          packageId: item.id,
          points: item.points
        },
        expiresAt: expiresAt.toISOString()
      }
      orders.unshift(order)
      response.statusCode = 201
      response.end(JSON.stringify({ order }))
      return
    }
    if (url.pathname.startsWith('/v1/orders/') && request.method === 'GET') {
      if (request.headers.authorization !== `Bearer ${TOKEN}`) {
        response.statusCode = 401
        response.end(
          JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in required.' } })
        )
        return
      }
      const orderId = decodeURIComponent(url.pathname.slice('/v1/orders/'.length))
      const order = orders.find((candidate) => candidate.id === orderId)
      if (!order) {
        response.statusCode = 404
        response.end(
          JSON.stringify({ error: { code: 'order_not_found', message: 'Order not found.' } })
        )
        return
      }
      response.end(JSON.stringify({ order }))
      return
    }
    if (url.pathname.startsWith('/__test/orders/') && url.pathname.endsWith('/pay')) {
      const orderId = decodeURIComponent(
        url.pathname.slice('/__test/orders/'.length, -'/pay'.length)
      )
      const order = orders.find((candidate) => candidate.id === orderId)
      if (!order) {
        response.statusCode = 404
        response.end(
          JSON.stringify({ error: { code: 'order_not_found', message: 'Order not found.' } })
        )
        return
      }
      if (order.status !== 'paid') {
        const paidAt = new Date().toISOString()
        const points = Number((order.metadata as { points?: unknown } | undefined)?.points ?? 0)
        order.status = 'paid'
        order.paidAt = paidAt
        order.pointsGranted = points
        addPoints(points, 'recharge', 'order', order.id, 'Point top-up')
      }
      response.end(JSON.stringify({ order, balance: account.balance }))
      return
    }

    response.statusCode = 404
    response.end(JSON.stringify({ error: { code: 'not_found', message: 'Not found.' } }))
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Soma account fixture has no TCP port.')
  }
  return { origin: `http://127.0.0.1:${address.port}`, server }
}

export const prepareSomaAccountForTest = async (app: ElectronApp): Promise<void> => {
  const service = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = service.origin
  app.addCleanupAudit(async () => {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    service.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      service.server.close((error) => (error ? reject(error) : resolve()))
    )
  })
}

export const activateSomaAccountForTest = async (app: ElectronApp): Promise<void> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await app.writeSomaCommerceSession({
        token: SOMA_ACCOUNT_SERVICE_TOKEN,
        expiresAt: SOMA_ACCOUNT_SERVICE_EXPIRES_AT
      })
      break
    } catch (error) {
      // A just-restarted Electron main process can lose one evaluate result. Retry only that
      // transport race; secure-storage and file-write failures must still fail the test.
      if (
        attempt >= 3 ||
        !(error instanceof Error) ||
        !error.message.includes('garbage collected')
      ) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  await app.page.reload({ waitUntil: 'domcontentloaded' })
}

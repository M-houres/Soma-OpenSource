import { describe, expect, it } from 'vitest'

import {
  somaCommerceAccountSchema,
  somaCommerceBalanceSummarySchema,
  somaCommerceCampaignSchema,
  somaCommerceCaseAccessSchema,
  somaCommerceCaseProductSchema,
  somaCommerceCreditPackageSchema,
  somaCommerceEntitlementSchema,
  somaCommerceInviteCodeSchema,
  somaCommerceInviteResultSchema,
  somaCommerceLedgerEntrySchema,
  somaCommerceOrderSchema,
  somaCommercePublicConfigSchema
} from './soma-commerce'

const serverPackage = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'starter',
  name: 'Starter',
  description: null,
  priceCents: 1000,
  currency: 'CNY',
  points: 1000,
  isActive: true,
  sortOrder: 1,
  metadata: {},
  createdAt: '2026-10-22T00:00:00.000Z',
  updatedAt: '2026-10-22T00:00:00.000Z'
} as const

const serverCaseProduct = {
  id: '22222222-2222-4222-8222-222222222222',
  sku: 'CASE-001',
  caseId: 'verified-case-001',
  slug: 'verified-case-001',
  title: 'Verified case',
  summary: 'A complete case',
  description: 'A complete case',
  accessType: 'paid',
  priceCents: 9900,
  currency: 'CNY',
  version: '1.0.0',
  coverUrl: null,
  isActive: true,
  listingStatus: 'published',
  publishedAt: '2026-10-22T00:00:00.000Z',
  archivedAt: null,
  sortOrder: 1,
  metadata: {},
  createdAt: '2026-10-22T00:00:00.000Z',
  updatedAt: '2026-10-22T00:00:00.000Z'
} as const

const serverEntitlement = {
  id: '33333333-3333-4333-8333-333333333333',
  caseProductId: serverCaseProduct.id,
  caseId: serverCaseProduct.caseId,
  caseSku: serverCaseProduct.sku,
  caseSlug: serverCaseProduct.slug,
  caseTitle: serverCaseProduct.title,
  caseVersion: serverCaseProduct.version,
  source: 'purchase',
  orderId: '44444444-4444-4444-8444-444444444444',
  grantedAt: '2026-10-22T00:00:00.000Z',
  revokedAt: null,
  revokeReason: null,
  metadata: {}
} as const

describe('soma commerce server-to-desktop contracts', () => {
  it('parses the real server serializers without relying on test-only fields', () => {
    expect(somaCommerceCreditPackageSchema.parse(serverPackage)).toMatchObject({
      code: 'starter',
      priceCents: 1000,
      points: 1000
    })
    expect(somaCommerceCaseProductSchema.parse(serverCaseProduct)).toMatchObject({
      slug: 'verified-case-001',
      listingStatus: 'published',
      priceCents: 9900
    })
    expect(somaCommerceEntitlementSchema.parse(serverEntitlement)).toMatchObject({
      caseVersion: '1.0.0',
      caseSku: 'CASE-001'
    })
  })

  it('parses wallet, ledger, order and account responses as emitted by soma-ops', () => {
    expect(
      somaCommerceAccountSchema.parse({
        id: '55555555-5555-4555-8555-555555555555',
        phone: '13800138000',
        status: 'active',
        displayName: null,
        phoneVerifiedAt: '2026-10-22T00:00:00.000Z',
        createdAt: '2026-10-22T00:00:00.000Z',
        balance: 1000,
        balanceUnit: 'SOMA_POINTS'
      })
    ).toMatchObject({ balance: 1000, balanceUnit: 'SOMA_POINTS' })

    expect(
      somaCommerceBalanceSummarySchema.parse({
        balance: 1000,
        reservedPoints: 120,
        availableBalance: 880,
        unit: 'SOMA_POINTS',
        pointsPerYuan: 1000,
        currency: 'CNY',
        trial: {
          pointsGranted: 10000,
          pointsRemaining: 10000,
          expiresAt: '2026-10-25T00:00:00.000Z',
          eligibleModelKeys: ['deepseek-chat'],
          active: true
        }
      })
    ).toMatchObject({
      reservedPoints: 120,
      availableBalance: 880,
      pointsPerYuan: 1000,
      trial: { active: true }
    })

    expect(
      somaCommerceLedgerEntrySchema.parse({
        id: '66666666-6666-4666-8666-666666666666',
        entryType: 'trial_grant',
        amount: 10000,
        balanceAfter: 10000,
        description: 'New-user trial credit',
        createdAt: '2026-10-22T00:00:00.000Z'
      })
    ).toMatchObject({ entryType: 'trial_grant', amount: 10000 })

    expect(
      somaCommerceOrderSchema.parse({
        id: '77777777-7777-4777-8777-777777777777',
        orderNo: 'SO20261022TEST',
        userId: '55555555-5555-4555-8555-555555555555',
        kind: 'case_product',
        status: 'payment_created',
        amountCents: 9900,
        currency: 'CNY',
        pointsToGrant: 0,
        pointsGranted: 0,
        paymentProvider: 'wechat',
        payPayload: { type: 'wechat_native_qr', codeUrl: 'weixin://wxpay/bizpayurl?pr=test' },
        providerTransactionId: null,
        metadata: {},
        expiresAt: '2026-10-22T00:30:00.000Z',
        paidAt: null,
        refundedAt: null,
        createdAt: '2026-10-22T00:00:00.000Z'
      })
    ).toMatchObject({ orderNo: 'SO20261022TEST', amountCents: 9900 })
  })

  it('drops an invalid WeChat group QR code without failing the public config', () => {
    const base = {
      announcement: null,
      features: {
        caseStore: true,
        skillMarketplace: true,
        invitations: true,
        campaigns: true,
        notifications: true,
        scheduledTasks: false,
        remoteSkillUpdates: true,
        computerUse: false,
        trial: true
      },
      site: {
        siteName: 'Soma',
        baseUrl: null,
        downloadUrl: null,
        docsUrl: null,
        termsUrl: null,
        privacyUrl: null,
        maintenanceMode: false,
        maintenanceMessage: '',
        allowedPlatforms: ['windows']
      }
    }
    const customerService = {
      email: null,
      wechat: null,
      qq: null,
      phone: null,
      workingHours: '工作日 09:00-18:00',
      responseWindowHours: 24,
      helpUrl: null
    }

    for (const wechatGroupQrUrl of ['http://cdn.soma.test/qr.png', 'not-a-url']) {
      const parsed = somaCommercePublicConfigSchema.parse({
        ...base,
        customerService: { ...customerService, wechatGroupQrUrl }
      })
      expect(parsed.customerService?.wechatGroupQrUrl).toBeUndefined()
      expect(parsed.site.siteName).toBe('Soma')
    }

    const parsed = somaCommercePublicConfigSchema.parse({
      ...base,
      customerService: {
        ...customerService,
        wechatGroupQrUrl: 'https://cdn.soma.test/qr.png'
      }
    })
    expect(parsed.customerService?.wechatGroupQrUrl).toBe('https://cdn.soma.test/qr.png')
  })

  it('parses public configuration, access, invite and campaign responses', () => {
    expect(
      somaCommercePublicConfigSchema.parse({
        announcement: null,
        customerService: {
          email: null,
          wechat: null,
          qq: null,
          phone: null,
          workingHours: '工作日 09:00-18:00',
          responseWindowHours: 24,
          helpUrl: null
        },
        features: {
          caseStore: true,
          skillMarketplace: true,
          invitations: true,
          campaigns: true,
          notifications: true,
          scheduledTasks: false,
          remoteSkillUpdates: true,
          computerUse: false,
          trial: true
        },
        site: {
          siteName: 'Soma',
          baseUrl: null,
          downloadUrl: null,
          docsUrl: null,
          termsUrl: null,
          privacyUrl: null,
          maintenanceMode: false,
          maintenanceMessage: '',
          allowedPlatforms: ['windows']
        }
      })
    ).toMatchObject({ features: { caseStore: true }, site: { siteName: 'Soma' } })

    expect(
      somaCommerceCaseAccessSchema.parse({
        caseId: serverCaseProduct.id,
        access: 'entitled',
        product: serverCaseProduct,
        entitlement: serverEntitlement
      })
    ).toMatchObject({ access: 'entitled' })

    expect(
      somaCommerceInviteResultSchema.parse({
        redemptionId: '88888888-8888-4888-8888-888888888888',
        inviteCode: 'SOMAABCDEF123456',
        inviteeRewardPoints: 2000,
        inviterRewardPoints: 2000,
        replayed: false
      })
    ).toMatchObject({ inviteeRewardPoints: 2000, inviterRewardPoints: 2000 })

    expect(
      somaCommerceInviteCodeSchema.parse({
        code: 'SOMAABCDEF123456',
        inviteeRewardPoints: 2000,
        inviterRewardPoints: 2000,
        startsAt: '2026-10-22T00:00:00.000Z',
        endsAt: null,
        maxRedemptions: 100,
        redeemedCount: 4,
        shareText: '加入 Soma 并使用邀请码 SOMAABCDEF123456'
      })
    ).toMatchObject({ code: 'SOMAABCDEF123456', redeemedCount: 4 })

    expect(
      somaCommerceCampaignSchema.parse({
        id: '99999999-9999-4999-8999-999999999999',
        code: 'WELCOME',
        name: 'Welcome',
        description: 'Welcome campaign',
        startsAt: '2026-10-22T00:00:00.000Z',
        endsAt: '2026-10-29T00:00:00.000Z',
        rewardPoints: 500,
        rewardCaseProductId: serverCaseProduct.id,
        rewardCaseTitle: serverCaseProduct.title,
        rewardCaseBudgetPoints: 9900,
        claimedBudgetPoints: 0,
        perUserLimit: 1,
        rules: {}
      })
    ).toMatchObject({ code: 'WELCOME', rewardCaseTitle: serverCaseProduct.title })
  })

  it('rejects a case product that omits the operational publication state', () => {
    const { listingStatus: _, ...withoutStatus } = serverCaseProduct
    expect(_).toBeDefined()
    expect(() => somaCommerceCaseProductSchema.parse(withoutStatus)).toThrow()
  })
})

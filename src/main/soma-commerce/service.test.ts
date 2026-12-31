import { describe, expect, it, vi } from 'vitest'

import type { SomaOpsClient } from './ops-client'
import { SomaCommerceError } from './ops-client'
import type { SomaCommerceDeviceIdentity } from './device-identity'
import type { SomaResourceCatalogCache } from './resource-catalog-cache'
import { SomaCommerceService } from './service'
import type { SomaCommerceSessionStore } from './session-store'

const product = {
  id: '22222222-2222-4222-8222-222222222222',
  sku: 'CASE-001',
  caseId: 'verified-case-001',
  slug: 'verified-case-001',
  title: 'Verified case',
  summary: 'Verified',
  description: 'Verified',
  accessType: 'paid' as const,
  priceCents: 9900,
  currency: 'CNY' as const,
  version: '1.0.0',
  isActive: true,
  listingStatus: 'published' as const,
  sortOrder: 1
}

const sessionStore = (token?: string, accountId?: string): SomaCommerceSessionStore =>
  ({
    read: vi.fn(async () =>
      token
        ? {
            token,
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            ...(accountId ? { accountId } : {})
          }
        : undefined
    ),
    write: vi.fn(),
    clear: vi.fn()
  }) as unknown as SomaCommerceSessionStore

const deviceIdentity = {
  deviceKey: vi.fn(async () => '11111111-1111-4111-8111-111111111111')
} as unknown as SomaCommerceDeviceIdentity

const createService = (
  opsClient: SomaOpsClient,
  store: SomaCommerceSessionStore,
  configured: boolean
): SomaCommerceService => new SomaCommerceService(opsClient, store, configured, deviceIdentity)

const client = (overrides: Partial<SomaOpsClient> = {}): SomaOpsClient =>
  ({
    health: vi.fn(async () => undefined),
    getCaseProduct: vi.fn(async () => product),
    getEntitledCaseProduct: vi.fn(async () => product),
    getCaseDownloadCapability: vi.fn(async () => ({
      token: 'download-capability-token-1234567890abcdef',
      headerName: 'x-soma-case-download-capability',
      expiresAt: '2026-10-22T00:02:00.000Z'
    })),
    listEntitlements: vi.fn(async () => []),
    listPackages: vi.fn(async () => []),
    listLedger: vi.fn(async () => []),
    listOrders: vi.fn(async () => []),
    listUsage: vi.fn(async () => []),
    claimFreeCase: vi.fn(async () => undefined),
    createOrder: vi.fn(),
    getPublicConfig: vi.fn(async () => ({
      announcement: null,
      customerService: null,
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
    })),
    getBalanceSummary: vi.fn(),
    getMyInviteCode: vi.fn(),
    exportAccount: vi.fn(),
    deleteAccount: vi.fn(),
    listDevices: vi.fn(async () => []),
    revokeDevice: vi.fn(),
    revokeOtherSessions: vi.fn(),
    ...overrides
  }) as unknown as SomaOpsClient

describe('SomaCommerceService status', () => {
  it('recovers from one transient operations health failure', async () => {
    const health = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new SomaCommerceError('ops_unreachable', 'timed out'))
      .mockResolvedValueOnce(undefined)
    const service = createService(client({ health }), sessionStore(), true)

    await expect(service.getStatus()).resolves.toMatchObject({
      configured: true,
      reachable: true,
      authenticated: false
    })
    expect(health).toHaveBeenCalledTimes(2)
  })

  it('reports unavailable only after both health probes fail', async () => {
    const health = vi.fn(async () => {
      throw new SomaCommerceError('ops_unreachable', 'timed out')
    })
    const service = createService(client({ health }), sessionStore(), true)

    await expect(service.getStatus()).resolves.toMatchObject({
      configured: true,
      reachable: false,
      authenticated: false,
      error: 'timed out'
    })
    expect(health).toHaveBeenCalledTimes(2)
  })
})

describe('SomaCommerceService public resource catalog', () => {
  const publicConfig = (resources?: unknown) => ({
    announcement: null,
    customerService: null,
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
    },
    ...(resources === undefined ? {} : { resources })
  })

  it('falls back to the last verified cache when the hosted catalog is rejected', async () => {
    const cached = {
      version: 'cached-2026-11-20',
      signature: { keyId: 'test-key', value: 'test-signature' }
    }
    const cache = {
      read: vi.fn(async () => cached),
      write: vi.fn(async () => undefined)
    } as unknown as SomaResourceCatalogCache
    const service = new SomaCommerceService(
      client({ getPublicConfig: vi.fn(async () => publicConfig({ version: 'unsigned' })) }),
      sessionStore(),
      true,
      deviceIdentity,
      '1.6.9',
      cache
    )

    await expect(service.getPublicConfig()).resolves.toMatchObject({ resources: cached })
    expect(cache.read).toHaveBeenCalledWith('1.6.9')
    expect(cache.write).not.toHaveBeenCalled()
  })

  it('leaves resources unset when neither the hosted catalog nor the cache is valid', async () => {
    const cache = {
      read: vi.fn(async () => undefined),
      write: vi.fn(async () => undefined)
    } as unknown as SomaResourceCatalogCache
    const service = new SomaCommerceService(
      client({ getPublicConfig: vi.fn(async () => publicConfig({ version: 'unsigned' })) }),
      sessionStore(),
      true,
      deviceIdentity,
      '1.6.9',
      cache
    )

    await expect(service.getPublicConfig()).resolves.toMatchObject({ resources: undefined })
    expect(cache.write).not.toHaveBeenCalled()
  })
})

describe('SomaCommerceService case access', () => {
  it('uses the persisted account binding without a redundant session lookup', async () => {
    const session = vi.fn()
    const service = createService(
      client({ session }),
      sessionStore('token', '11111111-1111-4111-8111-111111111111'),
      true
    )

    await expect(service.getCurrentAccountId()).resolves.toBe(
      '11111111-1111-4111-8111-111111111111'
    )
    expect(session).not.toHaveBeenCalled()
  })

  it('backfills the account binding for an older session and persists it', async () => {
    const session = vi.fn(async () => ({
      id: '22222222-2222-4222-8222-222222222222',
      phone: '13800000000',
      status: 'active' as const,
      createdAt: '2026-10-22T00:00:00.000Z',
      balance: 0,
      balanceUnit: 'SOMA_POINTS' as const
    }))
    const store = sessionStore('token')
    const service = createService(client({ session }), store, true)

    await expect(service.getCurrentAccountId()).resolves.toBe(
      '22222222-2222-4222-8222-222222222222'
    )
    expect(session).toHaveBeenCalledWith('token')
    expect(store.write).toHaveBeenCalledWith({
      token: 'token',
      expiresAt: expect.any(String),
      accountId: '22222222-2222-4222-8222-222222222222'
    })
  })

  it('fails closed when the ops service is not configured', async () => {
    const service = createService(client(), sessionStore(), false)
    await expect(service.getCaseAccess('verified-case-001')).resolves.toMatchObject({
      access: 'not-configured'
    })
  })

  it('does not treat an unknown product or unauthenticated user as entitled', async () => {
    const unknown = createService(
      client({ getCaseProduct: vi.fn(async () => undefined) }),
      sessionStore(),
      true
    )
    await expect(unknown.getCaseAccess('missing')).resolves.toMatchObject({
      access: 'not-configured'
    })

    const signedOut = createService(client(), sessionStore(), true)
    await expect(signedOut.getCaseAccess('verified-case-001')).resolves.toMatchObject({
      access: 'login-required',
      message: expect.stringContaining('登录')
    })
  })

  it('returns entitled only for a live entitlement', async () => {
    const service = createService(
      client({
        listEntitlements: vi.fn(async () => [
          {
            id: '33333333-3333-4333-8333-333333333333',
            caseProductId: product.id,
            caseId: product.caseId,
            caseSku: product.sku,
            caseSlug: product.slug,
            caseTitle: product.title,
            caseVersion: product.version,
            source: 'purchase',
            grantedAt: '2026-10-22T00:00:00.000Z'
          }
        ])
      }),
      sessionStore('token'),
      true
    )

    await expect(service.getCaseAccess('verified-case-001')).resolves.toMatchObject({
      access: 'entitled'
    })
  })

  it('exposes authenticated delivery entitlements with product withdrawal state', async () => {
    const listEntitlements = vi.fn(async () => [
      {
        id: '33333333-3333-4333-8333-333333333333',
        caseProductId: product.id,
        caseId: product.caseId,
        caseSku: product.sku,
        caseSlug: product.slug,
        caseTitle: product.title,
        caseVersion: product.version,
        caseListingStatus: 'suspended' as const,
        caseIsActive: true,
        source: 'purchase',
        grantedAt: '2026-10-22T00:00:00.000Z'
      }
    ])
    const store = sessionStore('token')
    const service = createService(client({ listEntitlements }), store, true)

    await expect(service.listCaseDeliveryEntitlements()).resolves.toMatchObject([
      { caseId: product.caseId, caseListingStatus: 'suspended', caseIsActive: true }
    ])
    expect(listEntitlements).toHaveBeenCalledWith('token')
    expect(store.clear).not.toHaveBeenCalled()
  })

  it('uses the authenticated descriptor rather than public catalog metadata', async () => {
    const publicProduct = { ...product, metadata: { domain: 'Medicine' } }
    const entitledProduct = {
      ...product,
      metadata: {
        domain: 'Medicine',
        casePackageArtifact: {
          url: 'https://soma.restin.top/v1/case-packages/verified-case-001-1.0.0-abc.zip',
          sha256: 'a'.repeat(64),
          bytes: 42,
          signatureBase64: 'c2lnbmF0dXJl',
          signingKeyId: 'case-release-1'
        }
      }
    }
    const getEntitledCaseProduct = vi.fn(async () => entitledProduct)
    const service = createService(
      client({
        getCaseProduct: vi.fn(async () => publicProduct),
        getEntitledCaseProduct,
        listEntitlements: vi.fn(async () => [
          {
            id: '33333333-3333-4333-8333-333333333333',
            caseProductId: product.id,
            caseId: product.caseId,
            caseSku: product.sku,
            caseSlug: product.slug,
            caseTitle: product.title,
            caseVersion: product.version,
            source: 'purchase',
            grantedAt: '2026-10-22T00:00:00.000Z'
          }
        ])
      }),
      sessionStore('token'),
      true
    )

    await expect(service.getCaseAccess('verified-case-001', '1.0.0')).resolves.toMatchObject({
      access: 'entitled',
      product: { metadata: entitledProduct.metadata }
    })
    expect(getEntitledCaseProduct).toHaveBeenCalledWith('verified-case-001', '1.0.0', 'token')
  })

  it('keeps product access when the published case package advances versions', async () => {
    const currentProduct = { ...product, version: '2.0.0' }
    const getEntitledCaseProduct = vi.fn(async () => currentProduct)
    const service = createService(
      client({
        getCaseProduct: vi.fn(async () => currentProduct),
        getEntitledCaseProduct,
        listEntitlements: vi.fn(async () => [
          {
            id: '33333333-3333-4333-8333-333333333333',
            caseProductId: product.id,
            caseId: product.caseId,
            caseSku: product.sku,
            caseSlug: product.slug,
            caseTitle: product.title,
            caseVersion: '1.0.0',
            source: 'purchase',
            grantedAt: '2026-10-22T00:00:00.000Z'
          }
        ])
      }),
      sessionStore('token'),
      true
    )

    await expect(service.getCaseAccess('verified-case-001', '1.0.0')).resolves.toMatchObject({
      access: 'entitled',
      product: { version: '2.0.0' },
      entitlement: { caseVersion: '1.0.0' }
    })
    expect(getEntitledCaseProduct).toHaveBeenCalledWith('verified-case-001', '2.0.0', 'token')
  })

  it('requests a short-lived package capability for the authenticated case version', async () => {
    const getCaseDownloadCapability = vi.fn(async () => ({
      token: 'download-capability-token-1234567890abcdef',
      headerName: 'x-soma-case-download-capability' as const,
      expiresAt: '2026-10-22T00:02:00.000Z'
    }))
    const service = createService(
      client({ getCaseDownloadCapability }),
      sessionStore('token'),
      true
    )

    await expect(service.getCaseDownloadCapability('verified-case-001', '1.0.0')).resolves.toEqual({
      token: 'download-capability-token-1234567890abcdef',
      headerName: 'x-soma-case-download-capability',
      expiresAt: '2026-10-22T00:02:00.000Z'
    })
    expect(getCaseDownloadCapability).toHaveBeenCalledWith('token', 'verified-case-001', '1.0.0')
  })

  it('rejects a free claim for a paid product', async () => {
    const service = createService(client(), sessionStore('token'), true)
    await expect(service.claimFreeCase('verified-case-001')).rejects.toBeInstanceOf(
      SomaCommerceError
    )
  })

  it('exports the authenticated account without changing the local session', async () => {
    const store = sessionStore('token')
    const exported = { schemaVersion: 'soma.account-export.v1', account: { id: 'user-1' } }
    const service = createService(
      client({ exportAccount: vi.fn(async () => exported) }),
      store,
      true
    )

    await expect(service.exportAccount()).resolves.toEqual(exported)
    expect(store.clear).not.toHaveBeenCalled()
  })

  it('keeps the local session during the deletion grace window', async () => {
    const store = sessionStore('token')
    const deletion = {
      requestId: '44444444-4444-4444-8444-444444444444',
      status: 'pending' as const,
      requestedAt: '2026-10-22T00:00:00.000Z',
      finalizeAt: '2026-10-29T00:00:00.000Z',
      cancelledAt: null,
      finalizedAt: null,
      forfeitedPoints: 0,
      deletionId: null,
      retention: { version: '2026-10-22.1' }
    }
    const deleteAccount = vi.fn(async () => deletion)
    const service = createService(client({ deleteAccount }), store, true)

    await expect(service.deleteAccount('123456')).resolves.toEqual(deletion)
    expect(deleteAccount).toHaveBeenCalledWith('token', '123456', expect.any(String))
    expect(store.clear).not.toHaveBeenCalled()
  })

  it('clears the local session once a deletion is finalized', async () => {
    const store = sessionStore('token')
    const deletion = {
      requestId: '44444444-4444-4444-8444-444444444444',
      status: 'finalized' as const,
      requestedAt: '2026-10-22T00:00:00.000Z',
      finalizeAt: '2026-10-29T00:00:00.000Z',
      cancelledAt: null,
      finalizedAt: '2026-10-29T00:00:00.000Z',
      forfeitedPoints: 0,
      deletionId: '55555555-5555-4555-8555-555555555555',
      retention: { version: '2026-10-22.1' }
    }
    const deleteAccount = vi.fn(async () => deletion)
    const service = createService(client({ deleteAccount }), store, true)

    await expect(service.deleteAccount('123456')).resolves.toEqual(deletion)
    expect(store.clear).toHaveBeenCalledOnce()
  })

  it('lists and revokes account devices through the authenticated ops client', async () => {
    const device = {
      id: '55555555-5555-4555-8555-555555555555',
      platform: 'windows' as const,
      appVersion: '1.0.0',
      lastSeenAt: '2026-10-22T00:00:00.000Z',
      createdAt: '2026-10-22T00:00:00.000Z',
      activeSessionCount: 1
    }
    const revocation = { deviceId: device.id, revokedSessions: 1, alreadyRevoked: false }
    const listDevices = vi.fn(async () => [device])
    const revokeDevice = vi.fn(async () => revocation)
    const revokeOtherSessions = vi.fn(async () => ({ revokedSessions: 2 }))
    const service = createService(
      client({ listDevices, revokeDevice, revokeOtherSessions }),
      sessionStore('token'),
      true
    )

    await expect(service.listDevices()).resolves.toEqual([device])
    await expect(service.revokeDevice(device.id)).resolves.toEqual(revocation)
    await expect(service.revokeOtherSessions()).resolves.toEqual({ revokedSessions: 2 })
    expect(revokeDevice).toHaveBeenCalledWith('token', device.id, expect.any(String))
    expect(revokeOtherSessions).toHaveBeenCalledWith('token', expect.any(String))
  })

  it('keeps the wallet available when the case store is disabled', async () => {
    const account = {
      id: '55555555-5555-4555-8555-555555555555',
      phone: '13800138000',
      status: 'active' as const,
      displayName: null,
      phoneVerifiedAt: '2026-10-22T00:00:00.000Z',
      createdAt: '2026-10-22T00:00:00.000Z',
      balance: 8706,
      balanceUnit: 'SOMA_POINTS' as const
    }
    const service = createService(
      client({
        session: vi.fn(async () => account),
        listEntitlements: vi.fn(async () => {
          throw new SomaCommerceError(
            'feature_disabled',
            'Soma feature caseStore is disabled.',
            403
          )
        })
      }),
      sessionStore('token'),
      true
    )

    await expect(service.getWallet()).resolves.toMatchObject({
      account: { id: account.id, balance: 8706 },
      entitlements: []
    })
  })

  it('still fails the wallet when the entitlement request fails for another reason', async () => {
    const service = createService(
      client({
        session: vi.fn(async () => ({
          id: '55555555-5555-4555-8555-555555555555',
          phone: '13800138000',
          status: 'active' as const,
          displayName: null,
          phoneVerifiedAt: '2026-10-22T00:00:00.000Z',
          createdAt: '2026-10-22T00:00:00.000Z',
          balance: 8706,
          balanceUnit: 'SOMA_POINTS' as const
        })),
        listEntitlements: vi.fn(async () => {
          throw new SomaCommerceError('ops_unreachable', 'Entitlement service unavailable.', 503)
        })
      }),
      sessionStore('token'),
      true
    )

    await expect(service.getWallet()).rejects.toMatchObject({
      code: 'ops_unreachable'
    })
  })
})

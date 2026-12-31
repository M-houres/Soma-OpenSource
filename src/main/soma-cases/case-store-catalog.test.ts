import { describe, expect, it, vi } from 'vitest'

import type { SomaCommerceCaseProduct, SomaCommerceEntitlement } from '../../shared/soma-commerce'
import type { SomaCaseCatalogEntry, SomaCaseProjectReceipt } from '../../shared/soma-cases'

import type { SomaCaseCatalogImportValue } from './case-catalog'
import { SomaCaseStoreCatalog } from './case-store-catalog'

type RemoteInstall = (
  product: SomaCommerceCaseProduct,
  request: { caseId: string; version: string }
) => Promise<typeof imported>

const entry = (overrides: Partial<SomaCaseCatalogEntry> = {}): SomaCaseCatalogEntry => ({
  id: 'verified-case-001',
  version: '1.0.0',
  title: 'Verified case',
  summary: 'A complete case',
  domain: 'Medicine',
  domainTags: ['Evidence'],
  difficulty: 'intermediate',
  estimatedMinutes: 45,
  pricingEligibility: 'paid-eligible',
  requiredSkillIds: [],
  requiredConnectorIds: [],
  variables: [],
  workflowSteps: [{ id: 'fetch', needs: [], usesVariables: [] }],
  verification: {
    status: 'passed',
    verifiedAt: '2026-10-22T00:00:00.000Z',
    evidencePath: 'evidence/verification.json'
  },
  ...overrides
})

const product = (overrides: Partial<SomaCommerceCaseProduct> = {}): SomaCommerceCaseProduct => ({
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
  isActive: true,
  listingStatus: 'published',
  sortOrder: 1,
  ...overrides
})

const entitlement = (
  overrides: Partial<SomaCommerceEntitlement> = {}
): SomaCommerceEntitlement => ({
  id: '33333333-3333-4333-8333-333333333333',
  caseProductId: '22222222-2222-4222-8222-222222222222',
  caseId: 'verified-case-001',
  caseSku: 'CASE-001',
  caseSlug: 'verified-case-001',
  caseTitle: 'Verified case',
  caseVersion: '1.0.0',
  caseListingStatus: 'published',
  caseIsActive: true,
  source: 'claim',
  grantedAt: '2026-10-22T00:00:00.000Z',
  revokedAt: null,
  ...overrides
})

const imported = {
  project: { id: 'project-1' },
  output: {
    projectId: 'project-1',
    caseId: 'verified-case-001',
    version: '1.0.0',
    title: 'Verified case',
    created: true
  },
  summary: {}
} as unknown as SomaCaseCatalogImportValue

const createCatalog = ({
  entries = [entry()],
  products = [product()],
  entitlements = [],
  access = 'entitled',
  listProductsRejects = false,
  currentAccountId = '11111111-1111-4111-8111-111111111111',
  receipts = {},
  remoteInstall
}: {
  entries?: SomaCaseCatalogEntry[]
  products?: SomaCommerceCaseProduct[]
  entitlements?: SomaCommerceEntitlement[]
  access?: string
  listProductsRejects?: boolean
  currentAccountId?: string
  receipts?: Record<string, SomaCaseProjectReceipt>
  remoteInstall?: RemoteInstall
} = {}): {
  catalog: SomaCaseStoreCatalog
  localList: ReturnType<typeof vi.fn>
  localImport: ReturnType<typeof vi.fn>
  findImportedProject: ReturnType<typeof vi.fn>
  getCaseAccess: ReturnType<typeof vi.fn>
  remoteInstall?: RemoteInstall
} => {
  const localList = vi.fn(async () => entries)
  const localImport = vi.fn(async () => imported)
  const findImportedProject = vi.fn(
    async (caseId: string, version: string, entitlementAccountId?: string) =>
      Object.entries(receipts).find(([, receipt]) => {
        if (receipt.caseId !== caseId || receipt.version !== version) return false
        return entitlementAccountId === undefined
          ? receipt.entitlementAccountId === undefined
          : receipt.entitlementAccountId === entitlementAccountId
      })?.[0]
  )
  const listCaseProducts = listProductsRejects
    ? vi.fn(async () => {
        throw new Error('ops unavailable')
      })
    : vi.fn(async () => products)
  const getCaseAccess = vi.fn(async () => ({ access }))
  const listCaseDeliveryEntitlements = vi.fn(async () => entitlements)
  const getCurrentAccountId = vi.fn(async () => currentAccountId)
  const getImportedProjectReceipt = vi.fn(async (projectId: string) => receipts[projectId])
  const catalog = new SomaCaseStoreCatalog({
    local: {
      list: localList,
      importCase: localImport,
      findImportedProject,
      getImportedProjectReceipt
    } as never,
    ...(remoteInstall ? { remote: { installCase: remoteInstall } } : {}),
    commerce: {
      listCaseProducts,
      listCaseDeliveryEntitlements,
      getCaseAccess,
      getCurrentAccountId
    }
  })
  return { catalog, localList, localImport, findImportedProject, getCaseAccess, remoteInstall }
}

describe('SomaCaseStoreCatalog operations truth', () => {
  it('does not expose an unimported local fixture when operations is unreachable', async () => {
    const { catalog } = createCatalog({
      entries: [entry({ pricingEligibility: 'not-for-sale' })],
      listProductsRejects: true
    })

    await expect(catalog.list()).resolves.toEqual([])
    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).rejects.toThrow('not published')
  })

  it('keeps an imported project visible but offers no new delivery while operations is unreachable', async () => {
    const { catalog, localImport } = createCatalog({
      entries: [entry({ importedProjectId: 'project-1' })],
      listProductsRejects: true
    })

    await expect(catalog.list()).resolves.toMatchObject([
      {
        id: 'verified-case-001',
        importedProjectId: 'project-1',
        commerce: { status: 'service-unavailable' }
      }
    ])
    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).rejects.toThrow('operations is unavailable')
    expect(localImport).not.toHaveBeenCalled()
  })

  it('shows the published operations version when an unimported local fixture differs', async () => {
    const { catalog, localImport } = createCatalog({ products: [product({ version: '2.0.0' })] })

    await expect(catalog.list()).resolves.toMatchObject([
      { id: 'verified-case-001', version: '2.0.0', commerce: { status: 'remote-only' } }
    ])
    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).rejects.toThrow('not published')
    expect(localImport).not.toHaveBeenCalled()
  })

  it('rechecks entitlement before downloading a remote package', async () => {
    const remoteInstall = vi.fn(async () => imported)
    const { catalog, localImport, getCaseAccess } = createCatalog({
      access: 'purchase-required',
      remoteInstall
    })

    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).rejects.toThrow('entitlement is required')
    expect(getCaseAccess).toHaveBeenCalledWith('verified-case-001', '1.0.0')
    expect(remoteInstall).not.toHaveBeenCalled()
    expect(localImport).not.toHaveBeenCalled()
  })

  it('downloads only after the operations catalog confirms the exact version and entitlement', async () => {
    const remoteInstall = vi.fn(async () => imported)
    const { catalog, localImport, getCaseAccess } = createCatalog({ remoteInstall })

    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).resolves.toBe(imported)
    expect(getCaseAccess).toHaveBeenCalledWith('verified-case-001', '1.0.0')
    expect(remoteInstall).toHaveBeenCalledWith(product(), {
      caseId: 'verified-case-001',
      version: '1.0.0'
    })
    expect(localImport).not.toHaveBeenCalled()
  })

  it('checks entitlement but fails closed when a remote package installer is unavailable', async () => {
    const { catalog, localImport, getCaseAccess } = createCatalog({
      entries: [],
      products: [product()],
      access: 'entitled'
    })

    const entries = await catalog.list()
    expect(entries).toMatchObject([
      {
        id: 'verified-case-001',
        version: '1.0.0',
        pricingEligibility: 'paid-eligible',
        commerce: { status: 'remote-only' }
      }
    ])
    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).rejects.toThrow('remote case package installer')
    expect(getCaseAccess).toHaveBeenCalledWith('verified-case-001', '1.0.0')
    expect(localImport).not.toHaveBeenCalled()
  })

  it('delegates an entitled operations-only product to the verified remote installer', async () => {
    const remoteInstall = vi.fn(async () => imported)
    const { catalog, localImport, getCaseAccess } = createCatalog({
      entries: [],
      products: [product()],
      remoteInstall
    })

    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).resolves.toBe(imported)
    expect(getCaseAccess).toHaveBeenCalledWith('verified-case-001', '1.0.0')
    expect(remoteInstall).toHaveBeenCalledWith(product(), {
      caseId: 'verified-case-001',
      version: '1.0.0'
    })
    expect(localImport).not.toHaveBeenCalled()
  })

  it('passes the authenticated signed descriptor to the remote installer', async () => {
    const remoteInstall = vi.fn(async () => imported)
    const descriptorProduct = product({
      metadata: {
        casePackageArtifact: {
          url: 'https://soma.restin.top/v1/case-packages/verified-case-001-1.0.0-abc.zip',
          sha256: 'a'.repeat(64),
          bytes: 42,
          signatureBase64: 'c2lnbmF0dXJl',
          signingKeyId: 'case-release-1'
        }
      }
    })
    const { catalog, getCaseAccess, localImport } = createCatalog({
      entries: [],
      products: [product()],
      remoteInstall
    })
    getCaseAccess.mockResolvedValue({ access: 'entitled', product: descriptorProduct })

    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).resolves.toBe(imported)
    expect(remoteInstall).toHaveBeenCalledWith(descriptorProduct, {
      caseId: 'verified-case-001',
      version: '1.0.0'
    })
    expect(localImport).not.toHaveBeenCalled()
  })

  it('rediscovers a remotely imported case as a runnable local project', async () => {
    const remoteInstall = vi.fn(async () => imported)
    const { catalog, findImportedProject } = createCatalog({
      entries: [],
      products: [product()],
      receipts: {
        'project-1': {
          schemaVersion: 1,
          caseId: 'verified-case-001',
          version: '1.0.0',
          title: 'Verified case',
          importedAt: '2026-10-22T00:00:00.000Z',
          entitlementAccountId: '11111111-1111-4111-8111-111111111111'
        }
      },
      remoteInstall
    })

    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).resolves.toBe(imported)
    findImportedProject.mockResolvedValue('project-1')

    await expect(catalog.list()).resolves.toMatchObject([
      {
        id: 'verified-case-001',
        version: '1.0.0',
        importedProjectId: 'project-1',
        commerce: { status: 'remote-only' }
      }
    ])
    await expect(catalog.findImportedProjectCase('project-1')).resolves.toMatchObject({
      id: 'verified-case-001',
      version: '1.0.0',
      importedProjectId: 'project-1'
    })
  })

  it('offers a newer published version as an explicit update while retaining the installed Project', async () => {
    const remoteInstall = vi.fn(async () => imported)
    const { catalog, localImport } = createCatalog({
      entries: [entry({ importedProjectId: 'project-v1' })],
      products: [product(), product({ version: '2.0.0', title: 'Verified case v2' })],
      receipts: {
        'project-v1': {
          schemaVersion: 1,
          caseId: 'verified-case-001',
          version: '1.0.0',
          title: 'Verified case',
          importedAt: '2026-10-22T00:00:00.000Z',
          entitlementAccountId: '11111111-1111-4111-8111-111111111111'
        }
      },
      remoteInstall
    })

    await expect(catalog.list()).resolves.toMatchObject([
      {
        id: 'verified-case-001',
        version: '2.0.0',
        title: 'Verified case v2',
        importedProjectId: 'project-v1',
        installedVersion: '1.0.0',
        commerce: { status: 'remote-only' }
      }
    ])

    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '2.0.0' })
    ).resolves.toBe(imported)
    expect(remoteInstall).toHaveBeenCalledWith(
      expect.objectContaining({ caseId: 'verified-case-001', version: '2.0.0' }),
      { caseId: 'verified-case-001', version: '2.0.0' }
    )
    expect(localImport).not.toHaveBeenCalled()

    await expect(catalog.findImportedProjectCase('project-v1')).resolves.toMatchObject({
      id: 'verified-case-001',
      version: '1.0.0',
      installedVersion: '1.0.0',
      importedProjectId: 'project-v1',
      commerce: { status: 'remote-only', product: { version: '1.0.0' } }
    })
  })

  it('uses the receipt version, not the latest store card, for an installed Project', async () => {
    const { catalog } = createCatalog({
      entries: [entry({ importedProjectId: 'project-v1' })],
      products: [product({ version: '2.0.0', title: 'Verified case v2' })],
      receipts: {
        'project-v1': {
          schemaVersion: 1,
          caseId: 'verified-case-001',
          version: '1.0.0',
          title: 'Verified case',
          importedAt: '2026-10-22T00:00:00.000Z',
          entitlementAccountId: '11111111-1111-4111-8111-111111111111'
        }
      }
    })

    await expect(catalog.findImportedProjectCase('project-v1')).resolves.toMatchObject({
      id: 'verified-case-001',
      version: '1.0.0',
      title: 'Verified case',
      installedVersion: '1.0.0',
      importedProjectId: 'project-v1'
    })
  })

  it('keeps an installed exact version marked with its installed version', async () => {
    const { catalog } = createCatalog({
      entries: [entry()],
      products: [product()],
      receipts: {
        'project-1': {
          schemaVersion: 1,
          caseId: 'verified-case-001',
          version: '1.0.0',
          title: 'Verified case',
          importedAt: '2026-10-22T00:00:00.000Z',
          entitlementAccountId: '11111111-1111-4111-8111-111111111111'
        }
      }
    })

    await expect(catalog.list()).resolves.toMatchObject([
      {
        version: '1.0.0',
        installedVersion: '1.0.0',
        importedProjectId: 'project-1',
        commerce: { status: 'remote-only' }
      }
    ])
  })

  it('does not download an operations-only product without entitlement', async () => {
    const remoteInstall = vi.fn(async () => imported)
    const { catalog, getCaseAccess } = createCatalog({
      entries: [],
      products: [product()],
      access: 'purchase-required',
      remoteInstall
    })

    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).rejects.toThrow('entitlement is required')
    expect(getCaseAccess).toHaveBeenCalledWith('verified-case-001', '1.0.0')
    expect(remoteInstall).not.toHaveBeenCalled()
  })

  it('does not duplicate an unimported local fixture as a second store card', async () => {
    const { catalog } = createCatalog({ products: [product({ version: '2.0.0' })] })

    const entries = await catalog.list()
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ version: '2.0.0', commerce: { status: 'remote-only' } })
  })

  it('marks an imported local case withdrawn and blocks new runs after suspension', async () => {
    const { catalog } = createCatalog({
      entries: [entry({ importedProjectId: 'project-1' })],
      products: [],
      entitlements: [entitlement({ caseListingStatus: 'suspended' })]
    })

    const listed = await catalog.list()
    expect(listed).toMatchObject([
      {
        id: 'verified-case-001',
        importedProjectId: 'project-1',
        commerce: { status: 'withdrawn', withdrawalReason: 'suspended' }
      }
    ])
    await expect(catalog.authorizeCaseAccess(listed[0]!)).rejects.toThrow('暂停发布')
    await expect(
      catalog.importCase({ caseId: 'verified-case-001', version: '1.0.0' })
    ).rejects.toThrow('暂停发布')
  })

  it('keeps an imported remote case visible as withdrawn after archival', async () => {
    const { catalog, findImportedProject } = createCatalog({
      entries: [],
      products: [],
      entitlements: [
        entitlement({
          caseId: 'remote-case-001',
          caseTitle: 'Remote case',
          caseListingStatus: 'archived',
          caseArchivedAt: '2026-10-22T01:00:00.000Z'
        })
      ]
    })
    findImportedProject.mockResolvedValue('project-remote-1')

    await expect(catalog.list()).resolves.toMatchObject([
      {
        id: 'remote-case-001',
        title: 'Remote case',
        importedProjectId: 'project-remote-1',
        commerce: { status: 'withdrawn', withdrawalReason: 'archived' }
      }
    ])
  })
})

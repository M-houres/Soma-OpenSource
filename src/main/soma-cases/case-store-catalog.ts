import { createLogger, errorLogFields } from '@aipoch/diagnostics/node'

import type { SomaCommerceCaseProduct, SomaCommerceEntitlement } from '../../shared/soma-commerce'
import type {
  SomaCaseCatalogEntry,
  SomaCaseImportRequest,
  SomaCaseProjectReceipt
} from '../../shared/soma-cases'
import { somaCasePublicPreviewSchema } from '../../shared/soma-cases'

import type { SomaCaseCatalog, SomaCaseCatalogImportValue } from './case-catalog'

type SomaCaseWithdrawalReason = 'suspended' | 'archived' | 'inactive' | 'unpublished'

const log = createLogger('soma-cases:catalog')

const caseVersionKey = (caseId: string, version: string): string => `${caseId}@${version}`

const versionParts = (version: string): readonly number[] =>
  version
    .split('+')[0]!
    .split('-')[0]!
    .split('.')
    .map((part) => Number.parseInt(part, 10))

const compareCaseVersions = (left: string, right: string): number => {
  const leftParts = versionParts(left)
  const rightParts = versionParts(right)
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0)
    if (difference !== 0) return difference
  }
  return left.localeCompare(right)
}

const latestProduct = (
  products: readonly SomaCommerceCaseProduct[]
): SomaCommerceCaseProduct | undefined =>
  [...products].sort((left, right) => compareCaseVersions(left.version, right.version)).at(-1)

export type SomaCaseStoreCatalogDependencies = Readonly<{
  local: Pick<
    SomaCaseCatalog,
    'findImportedProject' | 'list' | 'getImportedProjectReceipt'
  >
  remote?: {
    installCase(
      product: SomaCommerceCaseProduct,
      request: SomaCaseImportRequest
    ): Promise<SomaCaseCatalogImportValue>
  }
  commerce: {
    listCaseProducts(): Promise<SomaCommerceCaseProduct[]>
    listCaseDeliveryEntitlements(): Promise<SomaCommerceEntitlement[]>
    getCaseAccess(
      caseId: string,
      version: string
    ): Promise<{
      access: string
      message?: string
      product?: SomaCommerceCaseProduct
    }>
    getCurrentAccountId(): Promise<string | undefined>
  }
}>

export class SomaCaseStoreCatalog {
  constructor(private readonly dependencies: SomaCaseStoreCatalogDependencies) {}

  private withdrawalReason(
    entitlement: SomaCommerceEntitlement
  ): SomaCaseWithdrawalReason | undefined {
    if (entitlement.caseIsActive === false) return 'inactive'
    switch (entitlement.caseListingStatus) {
      case 'suspended':
        return 'suspended'
      case 'archived':
        return 'archived'
      case 'draft':
        return 'unpublished'
      case 'published':
        return undefined
      default:
        return undefined
    }
  }

  private withdrawnRemoteEntry(
    entitlement: SomaCommerceEntitlement,
    reason: SomaCaseWithdrawalReason,
    importedProjectId: string
  ): SomaCaseCatalogEntry {
    return {
      id: entitlement.caseId,
      version: entitlement.caseVersion,
      title: entitlement.caseTitle,
      summary:
        'This case was withdrawn by Soma operations. Existing files remain available, but new runs are blocked.',
      domain: 'Research cases',
      domainTags: [],
      pricingEligibility: 'free',
      requiredSkillIds: [],
      requiredConnectorIds: [],
      variables: [],
      workflowSteps: [],
      detailStatus: 'store-summary',
      commerce: { status: 'withdrawn', withdrawalReason: reason },
      importedProjectId,
      installedVersion: entitlement.caseVersion
    }
  }

  private remoteOnlyEntry(
    product: SomaCommerceCaseProduct,
    installed?: Readonly<{ projectId: string; version: string }>
  ): SomaCaseCatalogEntry {
    const metadata = product.metadata ?? {}
    const domain =
      typeof metadata.domain === 'string' && metadata.domain.trim().length > 0
        ? metadata.domain.trim()
        : 'Research cases'
    const domainTags = Array.isArray(metadata.domainTags)
      ? metadata.domainTags.filter(
          (tag): tag is string => typeof tag === 'string' && tag.trim().length > 0
        )
      : []
    const publicPreview = somaCasePublicPreviewSchema.safeParse(metadata.publicPreview)
    return {
      id: product.caseId,
      version: product.version,
      title: product.title,
      summary: product.summary.trim() || product.description.trim() || product.title,
      domain,
      domainTags,
      pricingEligibility: product.accessType === 'paid' ? 'paid-eligible' : 'free',
      requiredSkillIds: [],
      requiredConnectorIds: [],
      variables: [],
      workflowSteps: [],
      ...(publicPreview.success ? { publicPreview: publicPreview.data } : {}),
      detailStatus: 'store-summary',
      commerce: { status: 'remote-only', product },
      ...(installed
        ? { importedProjectId: installed.projectId, installedVersion: installed.version }
        : {})
    }
  }

  private async listWithProducts(): Promise<{
    entries: SomaCaseCatalogEntry[]
    productsByCaseId: Map<string, SomaCommerceCaseProduct[]>
    withdrawalsByCaseVersion: Map<
      string,
      { entitlement: SomaCommerceEntitlement; reason: SomaCaseWithdrawalReason }
    >
    entitlements: SomaCommerceEntitlement[]
    serviceUnavailable: boolean
    currentAccountId?: string
  }> {
    const entries = await this.dependencies.local.list()
    let products: SomaCommerceCaseProduct[] = []
    let entitlements: SomaCommerceEntitlement[] = []
    let currentAccountId: string | undefined
    let serviceUnavailable = false
    try {
      const delivery = await Promise.all([
        this.dependencies.commerce.listCaseProducts(),
        this.dependencies.commerce.listCaseDeliveryEntitlements(),
        this.dependencies.commerce.getCurrentAccountId()
      ])
      products = delivery[0]
      entitlements = delivery[1]
      currentAccountId = delivery[2]
    } catch (error) {
      // Already-downloaded Projects remain visible, but no new package can be advertised or
      // downloaded without operations truth.
      log.warn('operations case catalog unavailable', errorLogFields(error))
      serviceUnavailable = true
    }
    const productsByCaseId = new Map<string, SomaCommerceCaseProduct[]>()
    for (const product of products) {
      const versions = productsByCaseId.get(product.caseId) ?? []
      if (!versions.some((candidate) => candidate.version === product.version)) {
        versions.push(product)
      }
      productsByCaseId.set(product.caseId, versions)
    }
    const withdrawalsByCaseVersion = new Map<
      string,
      { entitlement: SomaCommerceEntitlement; reason: SomaCaseWithdrawalReason }
    >()
    for (const entitlement of entitlements) {
      const reason = this.withdrawalReason(entitlement)
      if (reason) {
        withdrawalsByCaseVersion.set(caseVersionKey(entitlement.caseId, entitlement.caseVersion), {
          entitlement,
          reason
        })
      }
    }
    return {
      entries,
      productsByCaseId,
      withdrawalsByCaseVersion,
      entitlements,
      serviceUnavailable,
      currentAccountId
    }
  }

  async list(): Promise<SomaCaseCatalogEntry[]> {
    const {
      entries,
      productsByCaseId,
      withdrawalsByCaseVersion,
      entitlements,
      serviceUnavailable,
      currentAccountId
    } = await this.listWithProducts()
    const versionsByCaseId = new Map<string, Set<string>>()
    const rememberVersion = (caseId: string, version: string): void => {
      const versions = versionsByCaseId.get(caseId) ?? new Set<string>()
      versions.add(version)
      versionsByCaseId.set(caseId, versions)
    }
    for (const entry of entries) {
      rememberVersion(entry.id, entry.version)
    }
    for (const [caseId, products] of productsByCaseId) {
      for (const product of products) rememberVersion(caseId, product.version)
    }
    for (const entitlement of entitlements) {
      rememberVersion(entitlement.caseId, entitlement.caseVersion)
    }
    const installedByCaseId = new Map<string, Readonly<{ projectId: string; version: string }>>()
    const rememberInstalled = (caseId: string, version: string, projectId: string): void => {
      const current = installedByCaseId.get(caseId)
      if (!current || compareCaseVersions(version, current.version) >= 0) {
        installedByCaseId.set(caseId, { projectId, version })
      }
    }
    for (const entry of entries) {
      if (entry.importedProjectId) rememberInstalled(entry.id, entry.version, entry.importedProjectId)
    }
    const receiptLookups = await Promise.all(
      [...versionsByCaseId.entries()].flatMap(([caseId, versions]) =>
        [...versions].map(async (version) => ({
          caseId,
          version,
          projectId: await this.dependencies.local.findImportedProject(
            caseId,
            version,
            currentAccountId
          )
        }))
      )
    )
    for (const lookup of receiptLookups) {
      if (lookup.projectId) rememberInstalled(lookup.caseId, lookup.version, lookup.projectId)
    }
    const localEntries = entries.flatMap((entry): SomaCaseCatalogEntry[] => {
      const withdrawal = withdrawalsByCaseVersion.get(caseVersionKey(entry.id, entry.version))
      if (entry.importedProjectId && withdrawal) {
        return [
          {
            ...entry,
            installedVersion: entry.version,
            commerce: { status: 'withdrawn', withdrawalReason: withdrawal.reason }
          }
        ]
      }
      const products = productsByCaseId.get(entry.id) ?? []
      const exactProduct = products.find((product) => product.version === entry.version)
      const latest = latestProduct(products)
      if (latest && compareCaseVersions(latest.version, entry.version) > 0) {
        return [this.remoteOnlyEntry(latest, installedByCaseId.get(entry.id))]
      }
      if (exactProduct) {
        const installed = installedByCaseId.get(entry.id)
        return [
          {
            ...entry,
            ...(installed
              ? {
                  importedProjectId: installed.projectId,
                  installedVersion: installed.version
                }
              : {}),
            commerce: {
              // A published operations product is always delivered from the signed remote
              // package, even when a developer checkout also has a local fixture with the same id.
              status: 'remote-only',
              product: exactProduct
            }
          }
        ]
      }
      if (latest) {
        return [this.remoteOnlyEntry(latest, installedByCaseId.get(entry.id))]
      }
      if (entry.importedProjectId && serviceUnavailable) {
        return [
          {
            ...entry,
            commerce: { status: 'service-unavailable' },
            installedVersion: entry.version
          }
        ]
      }
      return []
    })
    const renderedLocalCaseIds = new Set(localEntries.map((entry) => entry.id))
    const remoteOnlyEntries = await Promise.all(
      [...productsByCaseId.entries()]
        .filter(([caseId]) => !renderedLocalCaseIds.has(caseId))
        .flatMap(([, products]) => {
          const latest = latestProduct(products)
          return latest ? [latest] : []
        })
        .map((product) => this.remoteOnlyEntry(product, installedByCaseId.get(product.caseId)))
    )
    const withdrawnRemoteEntries = (
      await Promise.all(
        [...withdrawalsByCaseVersion.values()].map(async ({ entitlement, reason }) => {
          if (renderedLocalCaseIds.has(entitlement.caseId)) return null
          if (productsByCaseId.has(entitlement.caseId)) return null
          const importedProjectId = await this.dependencies.local.findImportedProject(
            entitlement.caseId,
            entitlement.caseVersion,
            currentAccountId
          )
          return importedProjectId
            ? this.withdrawnRemoteEntry(entitlement, reason, importedProjectId)
            : null
        })
      )
    ).filter((entry): entry is SomaCaseCatalogEntry => entry !== null)
    return [...localEntries, ...remoteOnlyEntries, ...withdrawnRemoteEntries].sort(
      (left, right) =>
        left.domain.localeCompare(right.domain) || left.title.localeCompare(right.title)
    )
  }

  async importCase(request: SomaCaseImportRequest): Promise<SomaCaseCatalogImportValue> {
    const entry = (await this.list()).find(
      (candidate) => candidate.id === request.caseId && candidate.version === request.version
    )
    if (!entry) {
      throw new Error('This case version is not published in the Soma operations catalog.')
    }
    if (entry.commerce?.status === 'version-mismatch') {
      throw new Error(
        'The operations catalog version does not match the local case package version.'
      )
    }
    const entitledProduct = await this.authorizeCaseAccess(entry)
    if (
      entry.commerce?.status === 'available' ||
      entry.commerce?.status === 'remote-only'
    ) {
      if (!this.dependencies.remote) {
        throw new Error('This Soma build does not include the remote case package installer.')
      }
      const product = entitledProduct ?? entry.commerce.product
      if (!product) throw new Error('The remote case product metadata is missing.')
      return this.dependencies.remote.installCase(product, request)
    }
    throw new Error('This case is not available from the Soma operations catalog.')
  }

  async authorizeCaseAccess(
    entry: SomaCaseCatalogEntry
  ): Promise<SomaCommerceCaseProduct | undefined> {
    if (entry.commerce?.status === 'withdrawn') {
      const reason =
        entry.commerce.withdrawalReason === 'suspended'
          ? '暂停发布'
          : entry.commerce.withdrawalReason === 'archived'
            ? '已归档'
            : entry.commerce.withdrawalReason === 'inactive'
              ? '已停用'
              : '已撤回'
      throw new Error(
        `该案例已被 Soma 运营${reason}。已安装项目仍可查看或导出，但不能继续导入或运行。`
      )
    }
    if (entry.commerce?.status === 'service-unavailable') {
      throw new Error(
        'Soma operations is unavailable, so this commercial case cannot be verified or imported.'
      )
    }
    if (entry.commerce?.status !== 'available' && entry.commerce?.status !== 'remote-only') {
      throw new Error('This case is not available from the Soma operations catalog.')
    }
    const access = await this.dependencies.commerce.getCaseAccess(entry.id, entry.version)
    if (access.access !== 'entitled') {
      throw new Error(access.message ?? 'This case entitlement is required.')
    }
    return access.product
  }

  async findImportedProjectCase(projectId: string): Promise<SomaCaseCatalogEntry> {
    const receipt = await this.getImportedProjectReceipt(projectId)
    if (!receipt) {
      // Only a valid import receipt can prove that this Project is the installed version it claims
      // to be. The list fallback remains for older callers with a catalog-only entry.
      const entry = (await this.list()).find(
        (candidate) => candidate.importedProjectId === projectId
      )
      if (entry) return entry
      throw new Error('This Project is not an imported research case in the catalog.')
    }
    const localEntry = (await this.dependencies.local.list()).find(
      (candidate) => candidate.id === receipt.caseId && candidate.version === receipt.version
    )
    const { productsByCaseId, withdrawalsByCaseVersion, serviceUnavailable } =
      await this.listWithProducts()
    const product = productsByCaseId
      .get(receipt.caseId)
      ?.find((candidate) => candidate.version === receipt.version)
    const withdrawal = withdrawalsByCaseVersion.get(
      caseVersionKey(receipt.caseId, receipt.version)
    )
    const base = localEntry ?? (product ? this.remoteOnlyEntry(product) : undefined)
    if (!base) {
      // The Project and its receipt are already local truth. A packaged version removed from the
      // store must remain inspectable and exportable rather than disappearing as a broken card.
      return {
        id: receipt.caseId,
        version: receipt.version,
        title: receipt.title,
        summary: 'This installed research case is no longer listed in the Soma case catalog.',
        domain: 'Research cases',
        domainTags: [],
        pricingEligibility: 'free',
        requiredSkillIds: [],
        requiredConnectorIds: [],
        variables: [],
        workflowSteps: [],
        detailStatus: 'store-summary',
        commerce: { status: 'service-unavailable' },
        importedProjectId: projectId,
        installedVersion: receipt.version
      }
    }
    return {
      ...base,
      importedProjectId: projectId,
      installedVersion: receipt.version,
      ...(withdrawal
        ? { commerce: { status: 'withdrawn' as const, withdrawalReason: withdrawal.reason } }
        : product
          ? { commerce: { status: 'remote-only' as const, product } }
          : serviceUnavailable
            ? { commerce: { status: 'service-unavailable' as const } }
            : {})
    }
  }

  getImportedProjectReceipt(projectId: string): Promise<SomaCaseProjectReceipt | undefined> {
    return this.dependencies.local.getImportedProjectReceipt(projectId)
  }
}

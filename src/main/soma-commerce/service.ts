import { randomUUID } from 'node:crypto'

import type {
  SomaCommerceAccount,
  SomaCommerceAccountDeletion,
  SomaCommerceAccountExport,
  SomaCommerceAnnouncement,
  SomaCommerceAnnouncementDismissResult,
  SomaCommerceAnnouncementVersion,
  SomaCommerceBalanceSummary,
  SomaCommerceCampaign,
  SomaCommerceCampaignClaimResult,
  SomaCommerceCampaignSubmission,
  SomaCommerceCampaignSubmissionInput,
  SomaCommerceCaseAccess,
  SomaCommerceCaseDownloadCapability,
  SomaCommerceCaseProduct,
  SomaCommerceCreditPackage,
  SomaCommerceDailySignResult,
  SomaCommerceDailySignStatus,
  SomaCommerceDeletionCodeResult,
  SomaCommerceDevice,
  SomaCommerceDeviceRevocation,
  SomaCommerceEntitlement,
  SomaCommerceGrowthEventInput,
  SomaCommerceGrowthEventResult,
  SomaCommerceInviteCode,
  SomaCommerceInviteResult,
  SomaCommerceInvoiceEligibility,
  SomaCommerceInvoiceRequest,
  SomaCommerceManagedModel,
  SomaCommerceOrder,
  SomaCommerceOtherSessionsRevocation,
  SomaCommercePhoneChangeRequest,
  SomaCommercePhoneChangeResult,
  SomaCommerceProfileUpdate,
  SomaCommercePublicConfig,
  SomaCommerceRecoveryCode,
  SomaCommerceRecoveryCodeStatus,
  SomaCommerceRecoveryCompleteRequest,
  SomaCommerceRecoveryRequest,
  SomaCommerceRedemptionCodeResult,
  SomaCommerceRefundEligibility,
  SomaCommerceRefundRequest,
  SomaCommerceStatus,
  SomaCommerceWallet,
  SomaCommerceWechatBindingCodeRequest,
  SomaCommerceWechatBindingRequest,
  SomaCommerceWechatChallenge,
  SomaCommerceWechatChallengeRequest,
  SomaCommerceWechatLoginPoll
} from '../../shared/soma-commerce'
import {
  somaCommerceAccountSchema,
  somaCommerceAccountDeletionSchema,
  somaCommerceAccountExportSchema,
  somaCommerceAnnouncementDismissResultSchema,
  somaCommerceAnnouncementSchema,
  somaCommerceAnnouncementVersionSchema,
  somaCommerceBalanceSummarySchema,
  somaCommerceCaseProductSchema,
  somaCommerceCaseDownloadCapabilitySchema,
  somaCommerceCampaignClaimResultSchema,
  somaCommerceCampaignSchema,
  somaCommerceCampaignSubmissionInputSchema,
  somaCommerceCampaignSubmissionSchema,
  somaCommerceCreditPackageSchema,
  somaCommerceDailySignResultSchema,
  somaCommerceDailySignStatusSchema,
  somaCommerceDeletionCodeResultSchema,
  somaCommerceDeviceRevocationSchema,
  somaCommerceDeviceSchema,
  somaCommerceEntitlementSchema,
  somaCommerceGrowthEventInputSchema,
  somaCommerceGrowthEventResultSchema,
  somaCommerceInviteCodeSchema,
  somaCommerceInviteResultSchema,
  somaCommerceInvoiceEligibilitySchema,
  somaCommerceInvoiceRequestSchema,
  somaCommerceManagedModelSchema,
  somaCommerceLedgerEntrySchema,
  somaCommerceOrderSchema,
  somaCommerceOtherSessionsRevocationSchema,
  somaCommercePhoneChangeResultSchema,
  somaCommerceProfileUpdateSchema,
  somaCommercePublicConfigSchema,
  somaCommerceRedemptionCodeResultSchema,
  somaCommerceRefundEligibilitySchema,
  somaCommerceRefundRequestSchema,
  somaCommerceRecoveryCodeSchema,
  somaCommerceRecoveryCodeStatusSchema,
  somaCommerceUsageSchema,
  somaCommerceWechatChallengeSchema,
  somaCommerceWechatLoginPollSchema
} from '../../shared/soma-commerce'

import { SomaCommerceError, SomaOpsClient } from './ops-client'
import type { SomaCommerceDeviceIdentity } from './device-identity'
import type { SomaResourceCatalogCache } from './resource-catalog-cache'
import { verifySomaResourceCatalog } from './resource-catalog-verification'
import type { SomaCommerceSessionStore } from './session-store'

const newIdempotencyKey = (): string => randomUUID()

const isUnauthorized = (error: unknown): boolean =>
  error instanceof SomaCommerceError && error.status === 401

const isCaseStoreDisabled = (error: unknown): boolean =>
  error instanceof SomaCommerceError && /feature caseStore is disabled/iu.test(error.message)

export class SomaCommerceService {
  private readonly entitlementsInFlight = new Map<string, Promise<SomaCommerceEntitlement[]>>()

  constructor(
    private readonly client: SomaOpsClient,
    private readonly sessionStore: SomaCommerceSessionStore,
    private readonly configured: boolean,
    private readonly deviceIdentity: SomaCommerceDeviceIdentity,
    // Used only to refuse a hosted resource catalog that requires a newer desktop build.
    private readonly hostVersion: string = '0.0.0',
    private readonly resourceCatalogCache?: SomaResourceCatalogCache
  ) {}

  private async token(): Promise<string | undefined> {
    if (!this.configured) return undefined
    return (await this.sessionStore.read())?.token
  }

  private loadEntitlements(token: string): Promise<SomaCommerceEntitlement[]> {
    const existing = this.entitlementsInFlight.get(token)
    if (existing) return existing
    const request = this.client
      .listEntitlements(token)
      .then((items) => items.map((item) => somaCommerceEntitlementSchema.parse(item)))
      .finally(() => this.entitlementsInFlight.delete(token))
    this.entitlementsInFlight.set(token, request)
    return request
  }

  async getStatus(): Promise<SomaCommerceStatus> {
    if (!this.configured) {
      return {
        configured: false,
        reachable: false,
        authenticated: false,
        error: 'Soma 运营服务尚未配置。'
      }
    }
    try {
      await this.client.health()
    } catch {
      // A single cold or congested public connection must not force the customer to retry manually.
      await new Promise((resolve) => setTimeout(resolve, 250))
      try {
        await this.client.health()
      } catch (error) {
        return {
          configured: true,
          reachable: false,
          authenticated: false,
          error: error instanceof Error ? error.message : String(error)
        }
      }
    }
    const token = await this.token()
    if (!token) return { configured: true, reachable: true, authenticated: false }
    try {
      const account = somaCommerceAccountSchema.parse(await this.client.session(token))
      return { configured: true, reachable: true, authenticated: true, account }
    } catch (error) {
      if (isUnauthorized(error)) {
        await this.sessionStore.clear()
        return { configured: true, reachable: true, authenticated: false }
      }
      return {
        configured: true,
        reachable: true,
        authenticated: false,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  }

  async getPublicConfig(): Promise<SomaCommercePublicConfig> {
    if (!this.configured) {
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    }
    const parsed = somaCommercePublicConfigSchema.parse(
      await this.client.getPublicConfig(await this.token())
    )
    // The renderer cannot verify an Ed25519 signature and must never trust a signature field it
    // merely received. Verification happens here, before the payload crosses IPC. A valid remote
    // snapshot becomes the last-known-good catalog; a missing or rejected one falls back to the
    // previously verified snapshot, and only then to the bundled catalog.
    const verified = verifySomaResourceCatalog(parsed.resources, this.hostVersion)
    let resources = verified
    if (verified) {
      await this.resourceCatalogCache?.write(verified, this.hostVersion).catch(() => undefined)
    } else {
      resources = await this.resourceCatalogCache?.read(this.hostVersion).catch(() => undefined)
    }
    return {
      ...parsed,
      resources
    }
  }

  async requestPhoneCode(
    phone: string
  ): Promise<{ accepted: boolean; expiresInSeconds: number; resendInSeconds: number }> {
    if (!this.configured)
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    return this.client.requestPhoneCode(phone.trim())
  }

  async verifyPhoneCode(
    phone: string,
    code: string,
    termsVersion?: string,
    privacyVersion?: string
  ): Promise<{ account: SomaCommerceAccount; isNewUser: boolean; trialPointsGranted: number }> {
    if (!this.configured)
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    const login = await this.client.verifyPhoneCode(
      phone.trim(),
      code.trim(),
      await this.deviceIdentity.deviceKey(),
      { termsVersion, privacyVersion }
    )
    await this.sessionStore.write({
      token: login.token,
      expiresAt: login.expiresAt,
      accountId: login.user.id
    })
    return {
      account: somaCommerceAccountSchema.parse(login.user),
      isNewUser: login.isNewUser,
      trialPointsGranted: login.trialPointsGranted
    }
  }

  async startWechatLogin(
    input: SomaCommerceWechatChallengeRequest
  ): Promise<SomaCommerceWechatChallenge> {
    if (!this.configured) {
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    }
    return somaCommerceWechatChallengeSchema.parse(await this.client.startWechatLogin(input))
  }

  async pollWechatLogin(challengeId: string): Promise<SomaCommerceWechatLoginPoll> {
    if (!this.configured) {
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    }
    const result = await this.client.pollWechatLogin(
      challengeId,
      await this.deviceIdentity.deviceKey()
    )
    if (result.status !== 'complete') {
      return somaCommerceWechatLoginPollSchema.parse(result)
    }
    const account = somaCommerceAccountSchema.parse(result.user)
    await this.sessionStore.write({
      token: result.token,
      expiresAt: result.expiresAt,
      accountId: account.id
    })
    return somaCommerceWechatLoginPollSchema.parse({
      status: 'complete',
      expiresAt: result.expiresAt,
      account,
      isNewUser: result.isNewUser,
      trialPointsGranted: result.trialPointsGranted
    })
  }

  async requestWechatBindingCode(
    input: SomaCommerceWechatBindingCodeRequest
  ): Promise<{ accepted: boolean; expiresInSeconds: number; resendInSeconds: number }> {
    if (!this.configured) {
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    }
    return this.client.requestWechatBindingCode({
      challengeId: input.challengeId,
      phone: input.phone.trim()
    })
  }

  async completeWechatBinding(
    input: SomaCommerceWechatBindingRequest
  ): Promise<{ account: SomaCommerceAccount; isNewUser: boolean; trialPointsGranted: number }> {
    if (!this.configured) {
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    }
    const login = await this.client.completeWechatBinding(
      {
        challengeId: input.challengeId,
        phone: input.phone.trim(),
        code: input.code.trim()
      },
      await this.deviceIdentity.deviceKey()
    )
    const account = somaCommerceAccountSchema.parse(login.user)
    await this.sessionStore.write({
      token: login.token,
      expiresAt: login.expiresAt,
      accountId: account.id
    })
    return {
      account,
      isNewUser: login.isNewUser,
      trialPointsGranted: login.trialPointsGranted
    }
  }

  async logout(): Promise<void> {
    const token = await this.token()
    try {
      if (token) await this.client.logout(token)
    } finally {
      await this.sessionStore.clear()
    }
  }

  async getCurrentAccountId(): Promise<string | undefined> {
    if (!this.configured) return undefined
    const session = await this.sessionStore.read()
    if (!session) return undefined
    if (session.accountId) return session.accountId
    try {
      const account = somaCommerceAccountSchema.parse(await this.client.session(session.token))
      await this.sessionStore.write({
        token: session.token,
        expiresAt: session.expiresAt,
        accountId: account.id
      })
      return account.id
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async updateProfile(input: SomaCommerceProfileUpdate): Promise<SomaCommerceAccount> {
    const parsed = somaCommerceProfileUpdateSchema.parse(input)
    const token = await this.authenticatedToken()
    try {
      return somaCommerceAccountSchema.parse(await this.client.updateProfile(token, parsed))
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async exportAccount(): Promise<SomaCommerceAccountExport> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceAccountExportSchema.parse(await this.client.exportAccount(token))
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async requestAccountDeletionCode(): Promise<SomaCommerceDeletionCodeResult> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceDeletionCodeResultSchema.parse(
        await this.client.requestAccountDeletionCode(token)
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async getAccountDeletion(): Promise<SomaCommerceAccountDeletion | null> {
    const token = await this.authenticatedToken()
    try {
      const deletion = await this.client.getAccountDeletion(token)
      return deletion ? somaCommerceAccountDeletionSchema.parse(deletion) : null
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async deleteAccount(code: string): Promise<SomaCommerceAccountDeletion> {
    const token = await this.authenticatedToken()
    try {
      const deletion = somaCommerceAccountDeletionSchema.parse(
        await this.client.deleteAccount(token, code, newIdempotencyKey())
      )
      // A deletion request opens a grace window. Keep the local session so the
      // user can see the countdown and cancel; the ops service blocks model
      // access immediately. Only a finalized deletion ends the session.
      if (deletion.status === 'finalized') await this.sessionStore.clear()
      return deletion
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async cancelAccountDeletion(): Promise<SomaCommerceAccountDeletion> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceAccountDeletionSchema.parse(
        await this.client.cancelAccountDeletion(token, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async listDevices(): Promise<SomaCommerceDevice[]> {
    const token = await this.authenticatedToken()
    try {
      return (await this.client.listDevices(token)).map((item) =>
        somaCommerceDeviceSchema.parse(item)
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async revokeDevice(deviceId: string): Promise<SomaCommerceDeviceRevocation> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceDeviceRevocationSchema.parse(
        await this.client.revokeDevice(token, deviceId, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async revokeOtherSessions(): Promise<SomaCommerceOtherSessionsRevocation> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceOtherSessionsRevocationSchema.parse(
        await this.client.revokeOtherSessions(token, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async requestPhoneChangeCode(
    phone: string,
    purpose: 'old_phone' | 'new_phone'
  ): Promise<{ accepted: boolean; expiresInSeconds: number; resendInSeconds: number }> {
    const token = await this.authenticatedToken()
    try {
      return await this.client.requestPhoneChangeCode(token, phone.trim(), purpose)
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async changePhone(input: SomaCommercePhoneChangeRequest): Promise<SomaCommercePhoneChangeResult> {
    const token = await this.authenticatedToken()
    try {
      const accountId = await this.getCurrentAccountId()
      const result = await this.client.changePhone(
        token,
        input,
        await this.deviceIdentity.deviceKey()
      )
      await this.sessionStore.write({
        token: result.token,
        expiresAt: result.expiresAt,
        accountId
      })
      return somaCommercePhoneChangeResultSchema.parse({ phone: result.phone })
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async getRecoveryCodeStatus(): Promise<SomaCommerceRecoveryCodeStatus> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceRecoveryCodeStatusSchema.parse(
        await this.client.getRecoveryCodeStatus(token)
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async issueRecoveryCode(): Promise<SomaCommerceRecoveryCode> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceRecoveryCodeSchema.parse(await this.client.issueRecoveryCode(token))
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async requestRecoveryCode(
    input: SomaCommerceRecoveryRequest
  ): Promise<{ accepted: boolean; expiresInSeconds: number; resendInSeconds: number }> {
    if (!this.configured)
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    return this.client.requestRecoveryCode({
      recoveryCode: input.recoveryCode.trim(),
      phone: input.phone.trim()
    })
  }

  async completeRecovery(
    input: SomaCommerceRecoveryCompleteRequest
  ): Promise<{ account: SomaCommerceAccount; isNewUser: boolean; trialPointsGranted: number }> {
    if (!this.configured)
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    const login = await this.client.completeRecovery(
      {
        recoveryCode: input.recoveryCode.trim(),
        phone: input.phone.trim(),
        code: input.code.trim()
      },
      await this.deviceIdentity.deviceKey()
    )
    await this.sessionStore.write({
      token: login.token,
      expiresAt: login.expiresAt,
      accountId: login.user.id
    })
    return {
      account: somaCommerceAccountSchema.parse(login.user),
      isNewUser: false,
      trialPointsGranted: 0
    }
  }

  private async authenticatedToken(): Promise<string> {
    const token = await this.token()
    if (!token) throw new SomaCommerceError('authentication_required', '请先登录 Soma 账号。')
    return token
  }

  async getCaseDownloadAuthorization(): Promise<string> {
    return `Bearer ${await this.authenticatedToken()}`
  }

  async getCaseDownloadCapability(
    caseId: string,
    version: string
  ): Promise<SomaCommerceCaseDownloadCapability> {
    const token = await this.authenticatedToken()
    return somaCommerceCaseDownloadCapabilitySchema.parse(
      await this.client.getCaseDownloadCapability(token, caseId, version)
    )
  }

  async listPackages(): Promise<SomaCommerceCreditPackage[]> {
    if (!this.configured)
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    return (await this.client.listPackages()).map((item) =>
      somaCommerceCreditPackageSchema.parse(item)
    )
  }

  async listManagedModels(): Promise<SomaCommerceManagedModel[]> {
    if (!this.configured)
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    return (await this.client.listManagedModels()).map((item) =>
      somaCommerceManagedModelSchema.parse(item)
    )
  }

  async listCaseProducts(): Promise<SomaCommerceCaseProduct[]> {
    if (!this.configured) {
      throw new SomaCommerceError('ops_not_configured', 'Soma 运营服务尚未配置。')
    }
    return (await this.client.listCaseProducts()).map((item) =>
      somaCommerceCaseProductSchema.parse(item)
    )
  }

  async getBalanceSummary(): Promise<SomaCommerceBalanceSummary> {
    return somaCommerceBalanceSummarySchema.parse(
      await this.client.getBalanceSummary(await this.authenticatedToken())
    )
  }

  async getWallet(): Promise<SomaCommerceWallet> {
    const token = await this.authenticatedToken()
    try {
      const entitlements = this.client.listEntitlements(token).catch((error: unknown) => {
        if (isCaseStoreDisabled(error)) return []
        throw error
      })
      const [status, packages, ledger, orders, usage, resolvedEntitlements] = await Promise.all([
        this.client.session(token),
        this.client.listPackages(),
        this.client.listLedger(token),
        this.client.listOrders(token),
        this.client.listUsage(token),
        entitlements
      ])
      return {
        account: somaCommerceAccountSchema.parse(status),
        packages: packages.map((item) => somaCommerceCreditPackageSchema.parse(item)),
        ledger: ledger.map((item) => somaCommerceLedgerEntrySchema.parse(item)),
        orders: orders.map((item) => somaCommerceOrderSchema.parse(item)),
        entitlements: resolvedEntitlements.map((item: SomaCommerceEntitlement) =>
          somaCommerceEntitlementSchema.parse(item)
        ),
        usage: usage.map((item) => somaCommerceUsageSchema.parse(item))
      }
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async getCaseAccess(caseId: string, _expectedVersion?: string): Promise<SomaCommerceCaseAccess> {
    void _expectedVersion
    if (!this.configured) {
      return {
        caseId,
        access: 'not-configured',
        message: 'Soma 运营服务尚未配置，无法验证案例权益。'
      }
    }
    const product = await this.client.getCaseProduct(caseId)
    if (!product) {
      return {
        caseId,
        access: 'not-configured',
        message: '该案例尚未在运营后台配置商品与权益，因此不能导入。'
      }
    }
    const parsedProduct = somaCommerceCaseProductSchema.parse(product)
    const token = await this.token()
    if (!token) {
      return {
        caseId,
        access: 'login-required',
        product: parsedProduct,
        message: '请先登录 Soma 账号，再领取或购买案例。'
      }
    }
    let entitlements
    try {
      entitlements = await this.loadEntitlements(token)
    } catch (error) {
      if (!isUnauthorized(error)) throw error
      await this.sessionStore.clear()
      return {
        caseId,
        access: 'login-required',
        product,
        message: '登录状态已失效，请重新登录后领取或购买案例。'
      }
    }
    const entitlement = entitlements.find(
      (item) => item.caseProductId === product.id && !item.revokedAt
    )
    if (entitlement) {
      const parsedEntitlement = somaCommerceEntitlementSchema.parse(entitlement)
      const entitledProduct = await this.client.getEntitledCaseProduct(
        caseId,
        parsedProduct.version,
        token
      )
      if (!entitledProduct) {
        throw new SomaCommerceError(
          'case_package_unavailable',
          '账号权益有效，但运营服务没有提供该版本的已签名案例包。'
        )
      }
      return {
        caseId,
        access: 'entitled',
        product: somaCommerceCaseProductSchema.parse(entitledProduct),
        entitlement: parsedEntitlement
      }
    }
    return {
      caseId,
      access: parsedProduct.accessType === 'free' ? 'claimable-free' : 'purchase-required',
      product: parsedProduct,
      message:
        parsedProduct.accessType === 'free'
          ? '该案例可免费领取，领取后才能导入。'
          : '该案例需要购买，完成支付并取得权益后才能导入。'
    }
  }

  async listCaseDeliveryEntitlements(): Promise<SomaCommerceEntitlement[]> {
    const token = await this.token()
    if (!token) return []
    try {
      return await this.loadEntitlements(token)
    } catch (error) {
      if (!isUnauthorized(error)) throw error
      await this.sessionStore.clear()
      return []
    }
  }

  async claimFreeCase(caseId: string, _expectedVersion?: string): Promise<void> {
    void _expectedVersion
    const token = await this.authenticatedToken()
    const product = await this.client.getCaseProduct(caseId)
    if (!product) {
      throw new SomaCommerceError(
        'case_not_in_ops_catalog',
        '该案例没有在 Soma 运营目录中配置，不能领取。'
      )
    }
    if (product.accessType !== 'free') {
      throw new SomaCommerceError('case_not_free', '该案例不是免费案例。')
    }
    await this.client.claimFreeCase(token, product.id)
  }

  async createCaseOrder(caseId: string, _expectedVersion?: string): Promise<SomaCommerceOrder> {
    void _expectedVersion
    const token = await this.authenticatedToken()
    const product = await this.client.getCaseProduct(caseId)
    if (!product) {
      throw new SomaCommerceError(
        'case_not_in_ops_catalog',
        '该案例没有在 Soma 运营目录中配置，不能购买。'
      )
    }
    if (product.accessType !== 'paid') {
      throw new SomaCommerceError('case_not_paid', '该案例不是付费案例。')
    }
    const order = await this.client.createOrder(
      token,
      { kind: 'case_product', caseProductId: product.id },
      newIdempotencyKey()
    )
    return somaCommerceOrderSchema.parse(order)
  }

  async createCreditPackageOrder(packageId: string): Promise<SomaCommerceOrder> {
    const token = await this.authenticatedToken()
    return somaCommerceOrderSchema.parse(
      await this.client.createOrder(
        token,
        { kind: 'credit_package', packageId },
        newIdempotencyKey()
      )
    )
  }

  async getOrder(orderId: string): Promise<SomaCommerceOrder> {
    return somaCommerceOrderSchema.parse(
      await this.client.getOrder(await this.authenticatedToken(), orderId)
    )
  }

  async cancelOrder(orderId: string): Promise<SomaCommerceOrder> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceOrderSchema.parse(
        await this.client.cancelOrder(token, orderId, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async listRefundRequests(): Promise<SomaCommerceRefundRequest[]> {
    const token = await this.authenticatedToken()
    try {
      return (await this.client.listRefundRequests(token)).map((item) =>
        somaCommerceRefundRequestSchema.parse(item)
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async getRefundEligibility(orderId: string): Promise<SomaCommerceRefundEligibility> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceRefundEligibilitySchema.parse(
        await this.client.getRefundEligibility(token, orderId)
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async requestRefund(orderId: string, reason: string): Promise<SomaCommerceRefundRequest> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceRefundRequestSchema.parse(
        await this.client.requestRefund(token, orderId, reason, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async cancelRefundRequest(refundId: string): Promise<SomaCommerceRefundRequest> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceRefundRequestSchema.parse(
        await this.client.cancelRefundRequest(token, refundId, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async listInvoiceRequests(): Promise<SomaCommerceInvoiceRequest[]> {
    const token = await this.authenticatedToken()
    try {
      return (await this.client.listInvoiceRequests(token)).map((item) =>
        somaCommerceInvoiceRequestSchema.parse(item)
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async getInvoiceEligibility(orderId: string): Promise<SomaCommerceInvoiceEligibility> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceInvoiceEligibilitySchema.parse(
        await this.client.getInvoiceEligibility(token, orderId)
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async requestInvoice(
    orderId: string,
    input: {
      invoiceType: 'personal' | 'company'
      title: string
      taxId?: string
      email: string
      note?: string
    }
  ): Promise<SomaCommerceInvoiceRequest> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceInvoiceRequestSchema.parse(
        await this.client.requestInvoice(token, orderId, input, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async cancelInvoiceRequest(invoiceId: string): Promise<SomaCommerceInvoiceRequest> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceInvoiceRequestSchema.parse(
        await this.client.cancelInvoiceRequest(token, invoiceId, newIdempotencyKey())
      )
    } catch (error) {
      if (isUnauthorized(error)) await this.sessionStore.clear()
      throw error
    }
  }

  async redeemInvite(code: string): Promise<SomaCommerceInviteResult> {
    return somaCommerceInviteResultSchema.parse(
      await this.client.redeemInvite(
        await this.authenticatedToken(),
        code.trim(),
        newIdempotencyKey()
      )
    )
  }

  async getMyInviteCode(): Promise<SomaCommerceInviteCode> {
    return somaCommerceInviteCodeSchema.parse(
      await this.client.getMyInviteCode(await this.authenticatedToken())
    )
  }

  async getDailySignStatus(): Promise<SomaCommerceDailySignStatus> {
    return somaCommerceDailySignStatusSchema.parse(
      await this.client.getDailySignStatus(await this.authenticatedToken())
    )
  }

  async claimDailySign(): Promise<SomaCommerceDailySignResult> {
    return somaCommerceDailySignResultSchema.parse(
      await this.client.claimDailySign(await this.authenticatedToken(), newIdempotencyKey())
    )
  }

  async redeemCode(code: string): Promise<SomaCommerceRedemptionCodeResult> {
    return somaCommerceRedemptionCodeResultSchema.parse(
      await this.client.redeemCode(
        await this.authenticatedToken(),
        code.trim().toUpperCase(),
        newIdempotencyKey()
      )
    )
  }

  async listAnnouncements(): Promise<SomaCommerceAnnouncement[]> {
    const token = await this.token()
    if (!token) return []
    try {
      return (await this.client.listAnnouncements(token)).map((item) =>
        somaCommerceAnnouncementSchema.parse(item)
      )
    } catch (error) {
      if (!isUnauthorized(error)) throw error
      await this.sessionStore.clear()
      return []
    }
  }

  async getAnnouncementVersion(): Promise<SomaCommerceAnnouncementVersion> {
    const token = await this.authenticatedToken()
    try {
      return somaCommerceAnnouncementVersionSchema.parse(
        await this.client.getAnnouncementVersion(token)
      )
    } catch (error) {
      if (!isUnauthorized(error)) throw error
      await this.sessionStore.clear()
      throw error
    }
  }

  async dismissAnnouncement(
    announcementId: string
  ): Promise<SomaCommerceAnnouncementDismissResult> {
    return somaCommerceAnnouncementDismissResultSchema.parse(
      await this.client.dismissAnnouncement(await this.authenticatedToken(), announcementId)
    )
  }

  async listCampaigns(): Promise<SomaCommerceCampaign[]> {
    if (!this.configured) return []
    return (await this.client.listCampaigns()).map((item) => somaCommerceCampaignSchema.parse(item))
  }

  async claimCampaign(campaignId: string): Promise<SomaCommerceCampaignClaimResult> {
    return somaCommerceCampaignClaimResultSchema.parse(
      await this.client.claimCampaign(
        await this.authenticatedToken(),
        campaignId,
        newIdempotencyKey()
      )
    )
  }

  async listCampaignSubmissions(): Promise<SomaCommerceCampaignSubmission[]> {
    const result = await this.client.listCampaignSubmissions(await this.authenticatedToken())
    return result.map((item) => somaCommerceCampaignSubmissionSchema.parse(item))
  }

  async submitCampaignProof(
    campaignId: string,
    input: SomaCommerceCampaignSubmissionInput
  ): Promise<SomaCommerceCampaignSubmission> {
    const parsed = somaCommerceCampaignSubmissionInputSchema.parse(input)
    const result = await this.client.submitCampaignProof(
      await this.authenticatedToken(),
      campaignId,
      parsed,
      newIdempotencyKey()
    )
    return somaCommerceCampaignSubmissionSchema.parse(result)
  }

  async recordGrowthEvent(
    input: SomaCommerceGrowthEventInput
  ): Promise<SomaCommerceGrowthEventResult> {
    const parsed = somaCommerceGrowthEventInputSchema.parse(input)
    return somaCommerceGrowthEventResultSchema.parse(
      await this.client.recordGrowthEvent(await this.authenticatedToken(), parsed)
    )
  }
}

export { SomaCommerceError, SomaOpsClient }

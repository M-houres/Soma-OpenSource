import type {
  SomaCommerceAccount,
  SomaCommerceAccountDeletion,
  SomaCommerceAccountExport,
  SomaCommerceAnnouncement,
  SomaCommerceAnnouncementDismissResult,
  SomaCommerceAnnouncementVersion,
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
  SomaCommerceBalanceSummary,
  SomaCommerceInviteCode,
  SomaCommerceInviteResult,
  SomaCommerceInvoiceEligibility,
  SomaCommerceInvoiceRequest,
  SomaCommerceLedgerEntry,
  SomaCommerceLoginResult,
  SomaCommerceManagedModel,
  SomaCommerceOrder,
  SomaCommerceOtherSessionsRevocation,
  SomaCommercePhoneChangeRequest,
  SomaCommercePhoneChangeResult,
  SomaCommercePhoneCodeResult,
  SomaCommerceProfileUpdate,
  SomaCommercePublicConfig,
  SomaCommerceRecoveryCode,
  SomaCommerceRecoveryCodeStatus,
  SomaCommerceRecoveryCompleteRequest,
  SomaCommerceRecoveryRequest,
  SomaCommerceRedemptionCodeResult,
  SomaCommerceRefundEligibility,
  SomaCommerceRefundRequest,
  SomaCommerceUsage,
  SomaCommerceWechatBindingCodeRequest,
  SomaCommerceWechatBindingRequest,
  SomaCommerceWechatChallenge,
  SomaCommerceWechatChallengeRequest,
  SomaCommerceWechatLoginPoll
} from '../../shared/soma-commerce'
import { somaCommerceManagedModelSchema } from '../../shared/soma-commerce'

type FetchLike = typeof fetch

type BackendWechatLoginPoll =
  | Extract<SomaCommerceWechatLoginPoll, { status: 'pending' | 'needs_phone' | 'expired' }>
  | {
      status: 'complete'
      expiresAt: string
      token: string
      user: SomaCommerceAccount
      isNewUser: boolean
      trialPointsGranted: number
    }

const devicePayload = (deviceKey: string): Record<string, string> => ({
  deviceKey,
  platform:
    process.platform === 'win32'
      ? 'windows'
      : process.platform === 'darwin'
        ? 'macos'
        : process.platform === 'linux'
          ? 'linux'
          : 'unknown'
})

export class SomaCommerceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number
  ) {
    super(message)
    this.name = 'SomaCommerceError'
  }
}

type RequestOptions = Readonly<{
  method?: 'GET' | 'POST' | 'PATCH'
  body?: unknown
  token?: string
  idempotencyKey?: string
  timeoutMs?: number
  retries?: number
}>

const normalizeBaseUrl = (value: string): string => value.trim().replace(/\/+$/u, '')

// 52x are gateway/origin errors emitted by the CDN in front of the operations service. They are
// transient by nature (one edge or origin handshake failed), so a read that hits one is retried the
// same way as a dropped connection instead of surfacing as "service unavailable".
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 521, 522, 523, 524, 525])
const retryDelay = (attempt: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 250 * 3 ** attempt))

export class SomaOpsClient {
  readonly baseUrl: string

  constructor(
    baseUrl: string,
    private readonly fetchImpl?: FetchLike
  ) {
    this.baseUrl = normalizeBaseUrl(baseUrl)
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (options.body !== undefined) headers['content-type'] = 'application/json'
    if (options.token) headers.authorization = `Bearer ${options.token}`
    if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey

    const method = options.method ?? 'GET'
    const retries = options.retries ?? (method === 'GET' ? 2 : 0)
    let response: Response | undefined
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        response = await (this.fetchImpl ?? globalThis.fetch)(`${this.baseUrl}${path}`, {
          method,
          headers,
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
          signal: AbortSignal.timeout(options.timeoutMs ?? 30_000)
        })
      } catch (error) {
        if (attempt < retries) {
          await retryDelay(attempt)
          continue
        }
        throw new SomaCommerceError(
          'ops_unreachable',
          `Soma 运营服务无法连接：${error instanceof Error ? error.message : String(error)}`
        )
      }
      if (RETRYABLE_STATUS.has(response.status) && attempt < retries) {
        await response.body?.cancel().catch(() => undefined)
        await retryDelay(attempt)
        continue
      }
      break
    }
    if (!response) {
      throw new SomaCommerceError('ops_unreachable', 'Soma 运营服务没有返回响应。')
    }

    const text = await response.text()
    let payload: unknown
    try {
      payload = text ? JSON.parse(text) : undefined
    } catch {
      throw new SomaCommerceError(
        'ops_invalid_response',
        `Soma 运营服务返回了无法解析的响应（HTTP ${response.status}）。`,
        response.status
      )
    }
    if (!response.ok) {
      const errorPayload =
        payload && typeof payload === 'object' && 'error' in payload
          ? (payload as { error?: { code?: unknown; message?: unknown } }).error
          : undefined
      const code = typeof errorPayload?.code === 'string' ? errorPayload.code : 'ops_request_failed'
      const message =
        typeof errorPayload?.message === 'string'
          ? errorPayload.message
          : `Soma 运营服务请求失败（HTTP ${response.status}）。`
      throw new SomaCommerceError(code, message, response.status)
    }
    return payload as T
  }

  async health(): Promise<void> {
    await this.request<{ status?: string }>('/healthz', { timeoutMs: 10_000, retries: 0 })
  }

  async getPublicConfig(token?: string): Promise<SomaCommercePublicConfig> {
    return this.request('/v1/config/public', { ...(token ? { token } : {}) })
  }

  requestPhoneCode(phone: string): Promise<SomaCommercePhoneCodeResult> {
    return this.request('/v1/auth/phone/code', { method: 'POST', body: { phone } })
  }

  async verifyPhoneCode(
    phone: string,
    code: string,
    deviceKey: string,
    terms?: { termsVersion?: string; privacyVersion?: string }
  ): Promise<{
    token: string
    expiresAt: string
    user: SomaCommerceAccount
    isNewUser: boolean
    trialPointsGranted: number
  }> {
    return this.request('/v1/auth/phone/verify', {
      method: 'POST',
      body: {
        phone,
        code,
        ...(terms?.termsVersion
          ? { termsVersion: terms.termsVersion, privacyVersion: terms.privacyVersion }
          : {}),
        device: {
          deviceKey,
          platform:
            process.platform === 'win32'
              ? 'windows'
              : process.platform === 'darwin'
                ? 'macos'
                : process.platform === 'linux'
                  ? 'linux'
                  : 'unknown'
        }
      }
    })
  }

  startWechatLogin(
    request: SomaCommerceWechatChallengeRequest
  ): Promise<SomaCommerceWechatChallenge> {
    return this.request('/v1/auth/wechat/challenge', {
      method: 'POST',
      body: request
    })
  }

  pollWechatLogin(
    challengeId: string,
    deviceKey: string
  ): Promise<BackendWechatLoginPoll> {
    return this.request(
      `/v1/auth/wechat/challenge/${encodeURIComponent(challengeId)}/poll`,
      {
        method: 'POST',
        body: { device: devicePayload(deviceKey) }
      }
    )
  }

  requestWechatBindingCode(
    request: SomaCommerceWechatBindingCodeRequest
  ): Promise<SomaCommercePhoneCodeResult> {
    return this.request(
      `/v1/auth/wechat/challenge/${encodeURIComponent(request.challengeId)}/phone/code`,
      {
        method: 'POST',
        body: { phone: request.phone }
      }
    )
  }

  completeWechatBinding(
    request: SomaCommerceWechatBindingRequest,
    deviceKey: string
  ): Promise<{
    token: string
    expiresAt: string
    user: SomaCommerceAccount
    isNewUser: boolean
    trialPointsGranted: number
  }> {
    return this.request(
      `/v1/auth/wechat/challenge/${encodeURIComponent(request.challengeId)}/phone/verify`,
      {
        method: 'POST',
        body: {
          phone: request.phone,
          code: request.code,
          device: devicePayload(deviceKey)
        }
      }
    )
  }

  async session(token: string): Promise<SomaCommerceAccount> {
    const result = await this.request<{ user: SomaCommerceAccount }>('/v1/auth/session', { token })
    return result.user
  }

  async updateProfile(
    token: string,
    input: SomaCommerceProfileUpdate
  ): Promise<SomaCommerceAccount> {
    const result = await this.request<{ user: SomaCommerceAccount }>('/v1/me/profile', {
      method: 'PATCH',
      token,
      body: input
    })
    return result.user
  }

  async getBalanceSummary(token: string): Promise<SomaCommerceBalanceSummary> {
    return this.request('/v1/me/balance', { token })
  }

  async logout(token: string): Promise<void> {
    await this.request('/v1/auth/logout', { method: 'POST', token, body: {} })
  }

  async exportAccount(token: string): Promise<SomaCommerceAccountExport> {
    return this.request('/v1/me/export', { token, timeoutMs: 30_000 })
  }

  async requestAccountDeletionCode(token: string): Promise<SomaCommerceDeletionCodeResult> {
    return this.request('/v1/me/delete/code', {
      method: 'POST',
      token,
      body: {},
      timeoutMs: 30_000
    })
  }

  async getAccountDeletion(
    token: string
  ): Promise<SomaCommerceAccountDeletion | null> {
    const result = await this.request<{ deletion: SomaCommerceAccountDeletion | null }>(
      '/v1/me/delete',
      { token }
    )
    return result.deletion ?? null
  }

  async deleteAccount(
    token: string,
    code: string,
    idempotencyKey: string
  ): Promise<SomaCommerceAccountDeletion> {
    const result = await this.request<{ deletion: SomaCommerceAccountDeletion }>('/v1/me/delete', {
      method: 'POST',
      token,
      idempotencyKey,
      body: { confirmation: 'DELETE_MY_SOMA_ACCOUNT', code },
      timeoutMs: 30_000
    })
    return result.deletion
  }

  async cancelAccountDeletion(
    token: string,
    idempotencyKey: string
  ): Promise<SomaCommerceAccountDeletion> {
    const result = await this.request<{ deletion: SomaCommerceAccountDeletion }>(
      '/v1/me/delete/cancel',
      { method: 'POST', token, idempotencyKey, body: {}, timeoutMs: 30_000 }
    )
    return result.deletion
  }

  async listDevices(token: string): Promise<SomaCommerceDevice[]> {
    const result = await this.request<{ items?: SomaCommerceDevice[] }>('/v1/me/devices', {
      token
    })
    return result.items ?? []
  }

  async revokeDevice(
    token: string,
    deviceId: string,
    idempotencyKey: string
  ): Promise<SomaCommerceDeviceRevocation> {
    const result = await this.request<{ revocation: SomaCommerceDeviceRevocation }>(
      `/v1/me/devices/${encodeURIComponent(deviceId)}/revoke`,
      { method: 'POST', token, idempotencyKey, body: {} }
    )
    return result.revocation
  }

  async revokeOtherSessions(
    token: string,
    idempotencyKey: string
  ): Promise<SomaCommerceOtherSessionsRevocation> {
    return this.request('/v1/me/sessions/revoke-others', {
      method: 'POST',
      token,
      idempotencyKey,
      body: {}
    })
  }

  requestPhoneChangeCode(
    token: string,
    phone: string,
    purpose: 'old_phone' | 'new_phone'
  ): Promise<SomaCommercePhoneCodeResult> {
    return this.request('/v1/me/phone/code', {
      method: 'POST',
      token,
      body: { phone, purpose }
    })
  }

  async changePhone(
    token: string,
    input: SomaCommercePhoneChangeRequest,
    deviceKey: string
  ): Promise<{ token: string; expiresAt: string } & SomaCommercePhoneChangeResult> {
    return this.request('/v1/me/phone/change', {
      method: 'POST',
      token,
      body: { ...input, deviceKey }
    })
  }

  getRecoveryCodeStatus(token: string): Promise<SomaCommerceRecoveryCodeStatus> {
    return this.request('/v1/me/recovery-code', { token })
  }

  issueRecoveryCode(token: string): Promise<SomaCommerceRecoveryCode> {
    return this.request('/v1/me/recovery-code', { method: 'POST', token, body: {} })
  }

  requestRecoveryCode(input: SomaCommerceRecoveryRequest): Promise<SomaCommercePhoneCodeResult> {
    return this.request('/v1/auth/recovery/code', { method: 'POST', body: input })
  }

  async completeRecovery(
    input: SomaCommerceRecoveryCompleteRequest,
    deviceKey: string
  ): Promise<{
    token: string
    expiresAt: string
    user: SomaCommerceAccount
    isNewUser: boolean
    trialPointsGranted: number
  }> {
    return this.request('/v1/auth/recovery/complete', {
      method: 'POST',
      body: {
        ...input,
        device: {
          deviceKey,
          platform:
            process.platform === 'win32'
              ? 'windows'
              : process.platform === 'darwin'
                ? 'macos'
                : process.platform === 'linux'
                  ? 'linux'
                  : 'unknown'
        }
      }
    })
  }

  async listPackages(): Promise<SomaCommerceCreditPackage[]> {
    const result = await this.request<{ items?: SomaCommerceCreditPackage[] }>(
      '/v1/catalog/packages'
    )
    return result.items ?? []
  }

  async listManagedModels(): Promise<SomaCommerceManagedModel[]> {
    const result = await this.request<{ items?: unknown[] }>('/v1/catalog/models')
    return (result.items ?? []).map((item) => somaCommerceManagedModelSchema.parse(item))
  }

  async listCaseProducts(): Promise<SomaCommerceCaseProduct[]> {
    const result = await this.request<{ items?: SomaCommerceCaseProduct[] }>('/v1/catalog/cases')
    return result.items ?? []
  }

  async getCaseProduct(slug: string): Promise<SomaCommerceCaseProduct | undefined> {
    try {
      const result = await this.request<{ case?: SomaCommerceCaseProduct }>(
        `/v1/catalog/cases/${encodeURIComponent(slug)}`
      )
      return result.case
    } catch (error) {
      if (error instanceof SomaCommerceError && error.status === 404) return undefined
      throw error
    }
  }

  async getEntitledCaseProduct(
    caseId: string,
    version: string,
    token: string
  ): Promise<SomaCommerceCaseProduct | undefined> {
    try {
      const result = await this.request<{ case?: SomaCommerceCaseProduct }>(
        `/v1/me/cases/${encodeURIComponent(caseId)}/package?version=${encodeURIComponent(version)}`,
        { token }
      )
      return result.case
    } catch (error) {
      if (error instanceof SomaCommerceError && error.status === 404) return undefined
      throw error
    }
  }

  async getCaseDownloadCapability(
    token: string,
    caseId: string,
    version: string
  ): Promise<SomaCommerceCaseDownloadCapability> {
    return this.request(
      `/v1/me/cases/${encodeURIComponent(caseId)}/package-capability?version=${encodeURIComponent(version)}`,
      { method: 'POST', token, body: {} }
    )
  }

  async listEntitlements(token: string): Promise<SomaCommerceEntitlement[]> {
    const result = await this.request<{ items?: SomaCommerceEntitlement[] }>('/v1/me/cases', {
      token
    })
    return result.items ?? []
  }

  async listLedger(token: string): Promise<SomaCommerceLedgerEntry[]> {
    const result = await this.request<{ items?: SomaCommerceLedgerEntry[] }>('/v1/me/ledger', {
      token
    })
    return result.items ?? []
  }

  async listOrders(token: string): Promise<SomaCommerceOrder[]> {
    const result = await this.request<{ items?: SomaCommerceOrder[] }>('/v1/me/orders', { token })
    return result.items ?? []
  }

  async listUsage(token: string): Promise<SomaCommerceUsage[]> {
    const result = await this.request<{ items?: SomaCommerceUsage[] }>('/v1/me/usage', { token })
    return result.items ?? []
  }

  async claimFreeCase(token: string, caseProductId: string): Promise<void> {
    await this.request(`/v1/cases/${encodeURIComponent(caseProductId)}/claim-free`, {
      method: 'POST',
      token,
      body: {}
    })
  }

  async createOrder(
    token: string,
    request:
      | { kind: 'credit_package'; packageId: string }
      | { kind: 'case_product'; caseProductId: string },
    idempotencyKey: string
  ): Promise<SomaCommerceOrder> {
    const result = await this.request<{ order: SomaCommerceOrder }>('/v1/orders', {
      method: 'POST',
      token,
      idempotencyKey,
      body: request
    })
    return result.order
  }

  async getOrder(token: string, orderId: string): Promise<SomaCommerceOrder> {
    const result = await this.request<{ order: SomaCommerceOrder }>(
      `/v1/orders/${encodeURIComponent(orderId)}`,
      { token }
    )
    return result.order
  }

  async cancelOrder(
    token: string,
    orderId: string,
    idempotencyKey: string
  ): Promise<SomaCommerceOrder> {
    const result = await this.request<{ order: SomaCommerceOrder }>(
      `/v1/me/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: 'POST', token, idempotencyKey, body: {} }
    )
    return result.order
  }

  async listRefundRequests(token: string): Promise<SomaCommerceRefundRequest[]> {
    const result = await this.request<{ items?: SomaCommerceRefundRequest[] }>('/v1/me/refunds', {
      token
    })
    return result.items ?? []
  }

  async getRefundEligibility(
    token: string,
    orderId: string
  ): Promise<SomaCommerceRefundEligibility> {
    const result = await this.request<{ eligibility: SomaCommerceRefundEligibility }>(
      `/v1/me/orders/${encodeURIComponent(orderId)}/refund`,
      { token }
    )
    return result.eligibility
  }

  async requestRefund(
    token: string,
    orderId: string,
    reason: string,
    idempotencyKey: string
  ): Promise<SomaCommerceRefundRequest> {
    const result = await this.request<{ refund: SomaCommerceRefundRequest }>(
      `/v1/me/orders/${encodeURIComponent(orderId)}/refund`,
      { method: 'POST', token, idempotencyKey, body: { reason } }
    )
    return result.refund
  }

  async cancelRefundRequest(
    token: string,
    refundId: string,
    idempotencyKey: string
  ): Promise<SomaCommerceRefundRequest> {
    const result = await this.request<{ refund: SomaCommerceRefundRequest }>(
      `/v1/me/refunds/${encodeURIComponent(refundId)}/cancel`,
      { method: 'POST', token, idempotencyKey, body: {} }
    )
    return result.refund
  }

  async listInvoiceRequests(token: string): Promise<SomaCommerceInvoiceRequest[]> {
    const result = await this.request<{ items?: SomaCommerceInvoiceRequest[] }>(
      '/v1/me/invoices',
      { token }
    )
    return result.items ?? []
  }

  async getInvoiceEligibility(
    token: string,
    orderId: string
  ): Promise<SomaCommerceInvoiceEligibility> {
    const result = await this.request<{ eligibility: SomaCommerceInvoiceEligibility }>(
      `/v1/me/orders/${encodeURIComponent(orderId)}/invoice`,
      { token }
    )
    return result.eligibility
  }

  async requestInvoice(
    token: string,
    orderId: string,
    input: {
      invoiceType: 'personal' | 'company'
      title: string
      taxId?: string
      email: string
      note?: string
    },
    idempotencyKey: string
  ): Promise<SomaCommerceInvoiceRequest> {
    const result = await this.request<{ invoice: SomaCommerceInvoiceRequest }>(
      `/v1/me/orders/${encodeURIComponent(orderId)}/invoice`,
      { method: 'POST', token, idempotencyKey, body: input }
    )
    return result.invoice
  }

  async cancelInvoiceRequest(
    token: string,
    invoiceId: string,
    idempotencyKey: string
  ): Promise<SomaCommerceInvoiceRequest> {
    const result = await this.request<{ invoice: SomaCommerceInvoiceRequest }>(
      `/v1/me/invoices/${encodeURIComponent(invoiceId)}/cancel`,
      { method: 'POST', token, idempotencyKey, body: {} }
    )
    return result.invoice
  }

  async redeemInvite(
    token: string,
    code: string,
    idempotencyKey: string
  ): Promise<SomaCommerceInviteResult> {
    return this.request('/v1/invites/redeem', {
      method: 'POST',
      token,
      idempotencyKey,
      body: { code }
    })
  }

  async getMyInviteCode(token: string): Promise<SomaCommerceInviteCode> {
    const result = await this.request<{ invite: SomaCommerceInviteCode }>('/v1/me/invite-code', {
      method: 'POST',
      token,
      body: {}
    })
    return result.invite
  }

  async getDailySignStatus(token: string): Promise<SomaCommerceDailySignStatus> {
    const result = await this.request<{ status: SomaCommerceDailySignStatus }>(
      '/v1/me/daily-sign/status',
      { token }
    )
    return result.status
  }

  async claimDailySign(
    token: string,
    idempotencyKey: string
  ): Promise<SomaCommerceDailySignResult> {
    return this.request('/v1/me/daily-sign', {
      method: 'POST',
      token,
      idempotencyKey,
      body: {}
    })
  }

  async redeemCode(
    token: string,
    code: string,
    idempotencyKey: string
  ): Promise<SomaCommerceRedemptionCodeResult> {
    return this.request('/v1/redemption-codes/redeem', {
      method: 'POST',
      token,
      idempotencyKey,
      body: { code }
    })
  }

  async listAnnouncements(token: string): Promise<SomaCommerceAnnouncement[]> {
    const result = await this.request<{ items?: SomaCommerceAnnouncement[] }>('/v1/announcements', {
      token
    })
    return result.items ?? []
  }

  async getAnnouncementVersion(token: string): Promise<SomaCommerceAnnouncementVersion> {
    return this.request<SomaCommerceAnnouncementVersion>('/v1/announcements/version', { token })
  }

  async dismissAnnouncement(
    token: string,
    announcementId: string
  ): Promise<SomaCommerceAnnouncementDismissResult> {
    return this.request(`/v1/announcements/${encodeURIComponent(announcementId)}/dismiss`, {
      method: 'POST',
      token,
      body: {}
    })
  }

  async listCampaigns(): Promise<SomaCommerceCampaign[]> {
    const result = await this.request<{ items?: SomaCommerceCampaign[] }>('/v1/catalog/campaigns')
    return result.items ?? []
  }

  async claimCampaign(
    token: string,
    campaignId: string,
    idempotencyKey: string
  ): Promise<SomaCommerceCampaignClaimResult> {
    return this.request(`/v1/campaigns/${encodeURIComponent(campaignId)}/claim`, {
      method: 'POST',
      token,
      idempotencyKey
    })
  }

  async listCampaignSubmissions(token: string): Promise<SomaCommerceCampaignSubmission[]> {
    const result = await this.request<{ items?: SomaCommerceCampaignSubmission[] }>(
      '/v1/me/campaign-submissions',
      { token }
    )
    return result.items ?? []
  }

  async submitCampaignProof(
    token: string,
    campaignId: string,
    input: SomaCommerceCampaignSubmissionInput,
    idempotencyKey: string
  ): Promise<SomaCommerceCampaignSubmission> {
    const result = await this.request<{ submission: SomaCommerceCampaignSubmission }>(
      `/v1/campaigns/${encodeURIComponent(campaignId)}/submissions`,
      { method: 'POST', token, idempotencyKey, body: input }
    )
    return result.submission
  }

  async recordGrowthEvent(
    token: string,
    input: SomaCommerceGrowthEventInput
  ): Promise<SomaCommerceGrowthEventResult> {
    return this.request('/v1/growth/events', {
      method: 'POST',
      token,
      body: input
    })
  }
}

export function assertCaseAccess(value: SomaCommerceCaseAccess): SomaCommerceCaseAccess {
  if (value.access === 'entitled' || value.access === 'claimable-free') return value
  throw new SomaCommerceError(
    value.access === 'login-required'
      ? 'authentication_required'
      : value.access === 'not-configured'
        ? 'case_not_in_ops_catalog'
        : 'case_purchase_required',
    value.message ??
      (value.access === 'login-required'
        ? '请先登录 Soma 账号。'
        : value.access === 'not-configured'
          ? '该资源没有在 Soma 运营目录中配置，不能验证权益。'
          : '需要在 Soma 中打开该资源后才能验证权益。')
  )
}

export type { SomaCommerceLoginResult }

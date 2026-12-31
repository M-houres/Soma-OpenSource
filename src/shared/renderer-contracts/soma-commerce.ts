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
  SomaCommerceCreditPackage,
  SomaCommerceDailySignResult,
  SomaCommerceDailySignStatus,
  SomaCommerceDeletionCodeResult,
  SomaCommerceDevice,
  SomaCommerceDeviceRevocation,
  SomaCommerceGrowthEventInput,
  SomaCommerceGrowthEventResult,
  SomaCommerceInviteCode,
  SomaCommerceInviteResult,
  SomaCommerceInvoiceEligibility,
  SomaCommerceInvoiceRequest,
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
  SomaCommerceStatus,
  SomaCommerceWallet,
  SomaCommerceWechatBindingCodeRequest,
  SomaCommerceWechatBindingRequest,
  SomaCommerceWechatChallenge,
  SomaCommerceWechatChallengeRequest,
  SomaCommerceWechatLoginPoll
} from '../soma-commerce'

import { callable, LOCAL, RUNTIME_VALIDATED } from './definition'

export const contracts = {
  'somaCommerce.getStatus': callable<() => Promise<SomaCommerceStatus>>()('soma-commerce', [
    'soma-commerce:get-status',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.getPublicConfig': callable<() => Promise<SomaCommercePublicConfig>>()(
    'soma-commerce',
    ['soma-commerce:get-public-config', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.requestPhoneCode': callable<
    (phone: string) => Promise<SomaCommercePhoneCodeResult>
  >()('soma-commerce', [
    'soma-commerce:request-phone-code',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.verifyPhoneCode': callable<
    (request: {
      phone: string
      code: string
      termsVersion?: string
      privacyVersion?: string
    }) => Promise<SomaCommerceLoginResult>
  >()('soma-commerce', [
    'soma-commerce:verify-phone-code',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.startWechatLogin': callable<
    (request: SomaCommerceWechatChallengeRequest) => Promise<SomaCommerceWechatChallenge>
  >()('soma-commerce', [
    'soma-commerce:start-wechat-login',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.pollWechatLogin': callable<
    (challengeId: string) => Promise<SomaCommerceWechatLoginPoll>
  >()('soma-commerce', [
    'soma-commerce:poll-wechat-login',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.requestWechatBindingCode': callable<
    (request: SomaCommerceWechatBindingCodeRequest) => Promise<SomaCommercePhoneCodeResult>
  >()('soma-commerce', [
    'soma-commerce:request-wechat-binding-code',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.completeWechatBinding': callable<
    (request: SomaCommerceWechatBindingRequest) => Promise<SomaCommerceLoginResult>
  >()('soma-commerce', [
    'soma-commerce:complete-wechat-binding',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.logout': callable<() => Promise<{ loggedOut: true }>>()('soma-commerce', [
    'soma-commerce:logout',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.listPackages': callable<() => Promise<SomaCommerceCreditPackage[]>>()(
    'soma-commerce',
    ['soma-commerce:list-packages', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.listManagedModels': callable<() => Promise<SomaCommerceManagedModel[]>>()(
    'soma-commerce',
    ['soma-commerce:list-managed-models', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.getWallet': callable<() => Promise<SomaCommerceWallet>>()('soma-commerce', [
    'soma-commerce:get-wallet',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.getBalanceSummary': callable<() => Promise<SomaCommerceBalanceSummary>>()(
    'soma-commerce',
    ['soma-commerce:get-balance-summary', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.getCaseAccess': callable<
    (caseId: string, version: string) => Promise<SomaCommerceCaseAccess>
  >()('soma-commerce', [
    'soma-commerce:get-case-access',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.claimFreeCase': callable<
    (caseId: string, version: string) => Promise<{ claimed: true }>
  >()('soma-commerce', [
    'soma-commerce:claim-free-case',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.createCaseOrder': callable<
    (caseId: string, version: string) => Promise<SomaCommerceOrder>
  >()('soma-commerce', [
    'soma-commerce:create-case-order',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.createPackageOrder': callable<(packageId: string) => Promise<SomaCommerceOrder>>()(
    'soma-commerce',
    ['soma-commerce:create-package-order', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.getOrder': callable<(orderId: string) => Promise<SomaCommerceOrder>>()(
    'soma-commerce',
    ['soma-commerce:get-order', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.cancelOrder': callable<(orderId: string) => Promise<SomaCommerceOrder>>()(
    'soma-commerce',
    ['soma-commerce:cancel-order', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.listRefundRequests': callable<() => Promise<SomaCommerceRefundRequest[]>>()(
    'soma-commerce',
    ['soma-commerce:list-refund-requests', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.getRefundEligibility': callable<
    (orderId: string) => Promise<SomaCommerceRefundEligibility>
  >()('soma-commerce', [
    'soma-commerce:get-refund-eligibility',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.requestRefund': callable<
    (orderId: string, reason: string) => Promise<SomaCommerceRefundRequest>
  >()('soma-commerce', [
    'soma-commerce:request-refund',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.cancelRefundRequest': callable<
    (refundId: string) => Promise<SomaCommerceRefundRequest>
  >()('soma-commerce', [
    'soma-commerce:cancel-refund-request',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.listInvoiceRequests': callable<() => Promise<SomaCommerceInvoiceRequest[]>>()(
    'soma-commerce',
    ['soma-commerce:list-invoice-requests', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.getInvoiceEligibility': callable<
    (orderId: string) => Promise<SomaCommerceInvoiceEligibility>
  >()('soma-commerce', [
    'soma-commerce:get-invoice-eligibility',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.requestInvoice': callable<
    (
      orderId: string,
      input: {
        invoiceType: 'personal' | 'company'
        title: string
        taxId?: string
        email: string
        note?: string
      }
    ) => Promise<SomaCommerceInvoiceRequest>
  >()('soma-commerce', [
    'soma-commerce:request-invoice',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.cancelInvoiceRequest': callable<
    (invoiceId: string) => Promise<SomaCommerceInvoiceRequest>
  >()('soma-commerce', [
    'soma-commerce:cancel-invoice-request',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.redeemInvite': callable<(code: string) => Promise<SomaCommerceInviteResult>>()(
    'soma-commerce',
    ['soma-commerce:redeem-invite', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.listCampaigns': callable<() => Promise<SomaCommerceCampaign[]>>()('soma-commerce', [
    'soma-commerce:list-campaigns',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.getMyInviteCode': callable<() => Promise<SomaCommerceInviteCode>>()(
    'soma-commerce',
    ['soma-commerce:get-my-invite-code', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.getDailySignStatus': callable<() => Promise<SomaCommerceDailySignStatus>>()(
    'soma-commerce',
    ['soma-commerce:get-daily-sign-status', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.claimDailySign': callable<() => Promise<SomaCommerceDailySignResult>>()(
    'soma-commerce',
    ['soma-commerce:claim-daily-sign', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.redeemCode': callable<
    (code: string) => Promise<SomaCommerceRedemptionCodeResult>
  >()('soma-commerce', [
    'soma-commerce:redeem-code',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.listAnnouncements': callable<() => Promise<SomaCommerceAnnouncement[]>>()(
    'soma-commerce',
    ['soma-commerce:list-announcements', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.getAnnouncementVersion': callable<() => Promise<SomaCommerceAnnouncementVersion>>()(
    'soma-commerce',
    ['soma-commerce:get-announcement-version', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.dismissAnnouncement': callable<
    (announcementId: string) => Promise<SomaCommerceAnnouncementDismissResult>
  >()('soma-commerce', [
    'soma-commerce:dismiss-announcement',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.claimCampaign': callable<
    (campaignId: string) => Promise<SomaCommerceCampaignClaimResult>
  >()('soma-commerce', [
    'soma-commerce:claim-campaign',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.listCampaignSubmissions': callable<
    () => Promise<SomaCommerceCampaignSubmission[]>
  >()('soma-commerce', [
    'soma-commerce:list-campaign-submissions',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.submitCampaignProof': callable<
    (
      campaignId: string,
      input: SomaCommerceCampaignSubmissionInput
    ) => Promise<SomaCommerceCampaignSubmission>
  >()('soma-commerce', [
    'soma-commerce:submit-campaign-proof',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.recordGrowthEvent': callable<
    (input: SomaCommerceGrowthEventInput) => Promise<SomaCommerceGrowthEventResult>
  >()('soma-commerce', [
    'soma-commerce:record-growth-event',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.getAccount': callable<() => Promise<SomaCommerceAccount>>()('soma-commerce', [
    'soma-commerce:get-account',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.updateProfile': callable<
    (input: SomaCommerceProfileUpdate) => Promise<SomaCommerceAccount>
  >()('soma-commerce', [
    'soma-commerce:update-profile',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.exportAccount': callable<() => Promise<SomaCommerceAccountExport>>()(
    'soma-commerce',
    ['soma-commerce:export-account', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.deleteAccount': callable<
    (code: string) => Promise<SomaCommerceAccountDeletion>
  >()(
    'soma-commerce',
    ['soma-commerce:delete-account', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.requestAccountDeletionCode': callable<
    () => Promise<SomaCommerceDeletionCodeResult>
  >()('soma-commerce', [
    'soma-commerce:request-account-deletion-code',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.getAccountDeletion': callable<
    () => Promise<SomaCommerceAccountDeletion | null>
  >()('soma-commerce', [
    'soma-commerce:get-account-deletion',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.cancelAccountDeletion': callable<
    () => Promise<SomaCommerceAccountDeletion>
  >()('soma-commerce', [
    'soma-commerce:cancel-account-deletion',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.listDevices': callable<() => Promise<SomaCommerceDevice[]>>()('soma-commerce', [
    'soma-commerce:list-devices',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.revokeDevice': callable<
    (deviceId: string) => Promise<SomaCommerceDeviceRevocation>
  >()('soma-commerce', [
    'soma-commerce:revoke-device',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.revokeOtherSessions': callable<
    () => Promise<SomaCommerceOtherSessionsRevocation>
  >()('soma-commerce', [
    'soma-commerce:revoke-other-sessions',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.requestPhoneChangeCode': callable<
    (request: {
      phone: string
      purpose: 'old_phone' | 'new_phone'
    }) => Promise<SomaCommercePhoneCodeResult>
  >()('soma-commerce', [
    'soma-commerce:request-phone-change-code',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.changePhone': callable<
    (request: SomaCommercePhoneChangeRequest) => Promise<SomaCommercePhoneChangeResult>
  >()('soma-commerce', [
    'soma-commerce:change-phone',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.getRecoveryCodeStatus': callable<() => Promise<SomaCommerceRecoveryCodeStatus>>()(
    'soma-commerce',
    ['soma-commerce:get-recovery-code-status', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.issueRecoveryCode': callable<() => Promise<SomaCommerceRecoveryCode>>()(
    'soma-commerce',
    ['soma-commerce:issue-recovery-code', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCommerce.requestRecoveryCode': callable<
    (request: SomaCommerceRecoveryRequest) => Promise<SomaCommercePhoneCodeResult>
  >()('soma-commerce', [
    'soma-commerce:request-recovery-code',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCommerce.completeRecovery': callable<
    (request: SomaCommerceRecoveryCompleteRequest) => Promise<SomaCommerceLoginResult>
  >()('soma-commerce', [
    'soma-commerce:complete-recovery',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ])
} as const

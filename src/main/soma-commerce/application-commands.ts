import {
  somaCommerceAccountContract,
  somaCommerceAnnouncementVersionContract,
  somaCommerceBalanceSummaryContract,
  somaCommerceCaseAccessContract,
  somaCommerceChangePhoneContract,
  somaCommerceClaimCampaignContract,
  somaCommerceClaimDailySignContract,
  somaCommerceClaimFreeCaseContract,
  somaCommerceCompleteRecoveryContract,
  somaCommerceCreateCaseOrderContract,
  somaCommerceCreatePackageOrderContract,
  somaCommerceCancelAccountDeletionContract,
  somaCommerceCancelOrderContract,
  somaCommerceCancelRefundRequestContract,
  somaCommerceCancelInvoiceRequestContract,
  somaCommerceDeleteAccountContract,
  somaCommerceDismissAnnouncementContract,
  somaCommerceExportAccountContract,
  somaCommerceGetAccountDeletionContract,
  somaCommerceGetOrderContract,
  somaCommerceGetRefundEligibilityContract,
  somaCommerceGetInvoiceEligibilityContract,
  somaCommerceDailySignStatusContract,
  somaCommerceIssueRecoveryCodeContract,
  somaCommerceListCampaignsContract,
  somaCommerceListCampaignSubmissionsContract,
  somaCommerceListAnnouncementsContract,
  somaCommerceListDevicesContract,
  somaCommerceListManagedModelsContract,
  somaCommerceListPackagesContract,
  somaCommerceListRefundRequestsContract,
  somaCommerceListInvoiceRequestsContract,
  somaCommerceLogoutContract,
  somaCommerceMyInviteCodeContract,
  somaCommercePublicConfigContract,
  somaCommerceRecoveryCodeStatusContract,
  somaCommerceRecordGrowthEventContract,
  somaCommerceRedeemCodeContract,
  somaCommerceRedeemInviteContract,
  somaCommerceRequestPhoneChangeCodeContract,
  somaCommerceRequestPhoneCodeContract,
  somaCommerceRequestAccountDeletionCodeContract,
  somaCommerceRequestRecoveryCodeContract,
  somaCommerceRequestRefundContract,
  somaCommerceRequestInvoiceContract,
  somaCommerceRequestWechatBindingCodeContract,
  somaCommerceRevokeDeviceContract,
  somaCommerceRevokeOtherSessionsContract,
  somaCommerceStartWechatLoginContract,
  somaCommerceStatusContract,
  somaCommerceSubmitCampaignProofContract,
  somaCommerceCompleteWechatBindingContract,
  somaCommercePollWechatLoginContract,
  somaCommerceUpdateProfileContract,
  somaCommerceVerifyPhoneCodeContract,
  somaCommerceWalletContract
} from '../../shared/soma-commerce-application-command-contracts'
import {
  ApplicationCommandError,
  type ApplicationCommandErrorCode
} from '../../shared/application-command-contract'
import {
  defineApplicationCommand,
  defineApplicationCommandGroup,
  type ApplicationCommandInstallation,
  type ApplicationCommandRegistrar
} from '../application-command-router'
import { SomaCommerceError } from './ops-client'

import type { SomaCommerceService } from './service'
import type {
  SomaCommerceCampaignSubmissionInput,
  SomaCommerceGrowthEventInput
} from '../../shared/soma-commerce'
import type {
  SomaCommerceProfileUpdate,
  SomaCommercePhoneChangeRequest,
  SomaCommerceRecoveryCompleteRequest,
  SomaCommerceRecoveryRequest,
  SomaCommerceWechatBindingCodeRequest,
  SomaCommerceWechatBindingRequest,
  SomaCommerceWechatChallengeRequest
} from '../../shared/soma-commerce'

const commands = Object.freeze({
  getStatus: defineApplicationCommand<
    'soma-commerce:get-status',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getStatus']>>
  >('soma-commerce:get-status', somaCommerceStatusContract),
  getPublicConfig: defineApplicationCommand<
    'soma-commerce:get-public-config',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getPublicConfig']>>
  >('soma-commerce:get-public-config', somaCommercePublicConfigContract),
  requestPhoneCode: defineApplicationCommand<
    'soma-commerce:request-phone-code',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['requestPhoneCode']>>
  >('soma-commerce:request-phone-code', somaCommerceRequestPhoneCodeContract),
  verifyPhoneCode: defineApplicationCommand<
    'soma-commerce:verify-phone-code',
    readonly [
      { phone: string; code: string; termsVersion?: string; privacyVersion?: string }
    ],
    Awaited<ReturnType<SomaCommerceService['verifyPhoneCode']>>
  >('soma-commerce:verify-phone-code', somaCommerceVerifyPhoneCodeContract),
  startWechatLogin: defineApplicationCommand<
    'soma-commerce:start-wechat-login',
    readonly [SomaCommerceWechatChallengeRequest],
    Awaited<ReturnType<SomaCommerceService['startWechatLogin']>>
  >('soma-commerce:start-wechat-login', somaCommerceStartWechatLoginContract),
  pollWechatLogin: defineApplicationCommand<
    'soma-commerce:poll-wechat-login',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['pollWechatLogin']>>
  >('soma-commerce:poll-wechat-login', somaCommercePollWechatLoginContract),
  requestWechatBindingCode: defineApplicationCommand<
    'soma-commerce:request-wechat-binding-code',
    readonly [SomaCommerceWechatBindingCodeRequest],
    Awaited<ReturnType<SomaCommerceService['requestWechatBindingCode']>>
  >(
    'soma-commerce:request-wechat-binding-code',
    somaCommerceRequestWechatBindingCodeContract
  ),
  completeWechatBinding: defineApplicationCommand<
    'soma-commerce:complete-wechat-binding',
    readonly [SomaCommerceWechatBindingRequest],
    Awaited<ReturnType<SomaCommerceService['completeWechatBinding']>>
  >('soma-commerce:complete-wechat-binding', somaCommerceCompleteWechatBindingContract),
  logout: defineApplicationCommand<'soma-commerce:logout', readonly [], { loggedOut: true }>(
    'soma-commerce:logout',
    somaCommerceLogoutContract
  ),
  listPackages: defineApplicationCommand<
    'soma-commerce:list-packages',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listPackages']>>
  >('soma-commerce:list-packages', somaCommerceListPackagesContract),
  listManagedModels: defineApplicationCommand<
    'soma-commerce:list-managed-models',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listManagedModels']>>
  >('soma-commerce:list-managed-models', somaCommerceListManagedModelsContract),
  getWallet: defineApplicationCommand<
    'soma-commerce:get-wallet',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getWallet']>>
  >('soma-commerce:get-wallet', somaCommerceWalletContract),
  getBalanceSummary: defineApplicationCommand<
    'soma-commerce:get-balance-summary',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getBalanceSummary']>>
  >('soma-commerce:get-balance-summary', somaCommerceBalanceSummaryContract),
  getCaseAccess: defineApplicationCommand<
    'soma-commerce:get-case-access',
    readonly [string, string],
    Awaited<ReturnType<SomaCommerceService['getCaseAccess']>>
  >('soma-commerce:get-case-access', somaCommerceCaseAccessContract),
  claimFreeCase: defineApplicationCommand<
    'soma-commerce:claim-free-case',
    readonly [string, string],
    { claimed: true }
  >('soma-commerce:claim-free-case', somaCommerceClaimFreeCaseContract),
  createCaseOrder: defineApplicationCommand<
    'soma-commerce:create-case-order',
    readonly [string, string],
    Awaited<ReturnType<SomaCommerceService['createCaseOrder']>>
  >('soma-commerce:create-case-order', somaCommerceCreateCaseOrderContract),
  createPackageOrder: defineApplicationCommand<
    'soma-commerce:create-package-order',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['createCreditPackageOrder']>>
  >('soma-commerce:create-package-order', somaCommerceCreatePackageOrderContract),
  getOrder: defineApplicationCommand<
    'soma-commerce:get-order',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['getOrder']>>
  >('soma-commerce:get-order', somaCommerceGetOrderContract),
  cancelOrder: defineApplicationCommand<
    'soma-commerce:cancel-order',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['cancelOrder']>>
  >('soma-commerce:cancel-order', somaCommerceCancelOrderContract),
  listRefundRequests: defineApplicationCommand<
    'soma-commerce:list-refund-requests',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listRefundRequests']>>
  >('soma-commerce:list-refund-requests', somaCommerceListRefundRequestsContract),
  getRefundEligibility: defineApplicationCommand<
    'soma-commerce:get-refund-eligibility',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['getRefundEligibility']>>
  >('soma-commerce:get-refund-eligibility', somaCommerceGetRefundEligibilityContract),
  requestRefund: defineApplicationCommand<
    'soma-commerce:request-refund',
    readonly [string, string],
    Awaited<ReturnType<SomaCommerceService['requestRefund']>>
  >('soma-commerce:request-refund', somaCommerceRequestRefundContract),
  cancelRefundRequest: defineApplicationCommand<
    'soma-commerce:cancel-refund-request',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['cancelRefundRequest']>>
  >('soma-commerce:cancel-refund-request', somaCommerceCancelRefundRequestContract),
  listInvoiceRequests: defineApplicationCommand<
    'soma-commerce:list-invoice-requests',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listInvoiceRequests']>>
  >('soma-commerce:list-invoice-requests', somaCommerceListInvoiceRequestsContract),
  getInvoiceEligibility: defineApplicationCommand<
    'soma-commerce:get-invoice-eligibility',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['getInvoiceEligibility']>>
  >('soma-commerce:get-invoice-eligibility', somaCommerceGetInvoiceEligibilityContract),
  requestInvoice: defineApplicationCommand<
    'soma-commerce:request-invoice',
    readonly [
      string,
      {
        invoiceType: 'personal' | 'company'
        title: string
        taxId?: string
        email: string
        note?: string
      }
    ],
    Awaited<ReturnType<SomaCommerceService['requestInvoice']>>
  >('soma-commerce:request-invoice', somaCommerceRequestInvoiceContract),
  cancelInvoiceRequest: defineApplicationCommand<
    'soma-commerce:cancel-invoice-request',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['cancelInvoiceRequest']>>
  >('soma-commerce:cancel-invoice-request', somaCommerceCancelInvoiceRequestContract),
  redeemInvite: defineApplicationCommand<
    'soma-commerce:redeem-invite',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['redeemInvite']>>
  >('soma-commerce:redeem-invite', somaCommerceRedeemInviteContract),
  getMyInviteCode: defineApplicationCommand<
    'soma-commerce:get-my-invite-code',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getMyInviteCode']>>
  >('soma-commerce:get-my-invite-code', somaCommerceMyInviteCodeContract),
  getDailySignStatus: defineApplicationCommand<
    'soma-commerce:get-daily-sign-status',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getDailySignStatus']>>
  >('soma-commerce:get-daily-sign-status', somaCommerceDailySignStatusContract),
  claimDailySign: defineApplicationCommand<
    'soma-commerce:claim-daily-sign',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['claimDailySign']>>
  >('soma-commerce:claim-daily-sign', somaCommerceClaimDailySignContract),
  redeemCode: defineApplicationCommand<
    'soma-commerce:redeem-code',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['redeemCode']>>
  >('soma-commerce:redeem-code', somaCommerceRedeemCodeContract),
  listAnnouncements: defineApplicationCommand<
    'soma-commerce:list-announcements',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listAnnouncements']>>
  >('soma-commerce:list-announcements', somaCommerceListAnnouncementsContract),
  getAnnouncementVersion: defineApplicationCommand<
    'soma-commerce:get-announcement-version',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getAnnouncementVersion']>>
  >('soma-commerce:get-announcement-version', somaCommerceAnnouncementVersionContract),
  dismissAnnouncement: defineApplicationCommand<
    'soma-commerce:dismiss-announcement',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['dismissAnnouncement']>>
  >('soma-commerce:dismiss-announcement', somaCommerceDismissAnnouncementContract),
  listCampaigns: defineApplicationCommand<
    'soma-commerce:list-campaigns',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listCampaigns']>>
  >('soma-commerce:list-campaigns', somaCommerceListCampaignsContract),
  claimCampaign: defineApplicationCommand<
    'soma-commerce:claim-campaign',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['claimCampaign']>>
  >('soma-commerce:claim-campaign', somaCommerceClaimCampaignContract),
  listCampaignSubmissions: defineApplicationCommand<
    'soma-commerce:list-campaign-submissions',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listCampaignSubmissions']>>
  >('soma-commerce:list-campaign-submissions', somaCommerceListCampaignSubmissionsContract),
  submitCampaignProof: defineApplicationCommand<
    'soma-commerce:submit-campaign-proof',
    readonly [string, SomaCommerceCampaignSubmissionInput],
    Awaited<ReturnType<SomaCommerceService['submitCampaignProof']>>
  >('soma-commerce:submit-campaign-proof', somaCommerceSubmitCampaignProofContract),
  recordGrowthEvent: defineApplicationCommand<
    'soma-commerce:record-growth-event',
    readonly [SomaCommerceGrowthEventInput],
    Awaited<ReturnType<SomaCommerceService['recordGrowthEvent']>>
  >('soma-commerce:record-growth-event', somaCommerceRecordGrowthEventContract),
  getAccount: defineApplicationCommand<
    'soma-commerce:get-account',
    readonly [],
    NonNullable<Awaited<ReturnType<SomaCommerceService['getStatus']>>['account']>
  >('soma-commerce:get-account', somaCommerceAccountContract),
  updateProfile: defineApplicationCommand<
    'soma-commerce:update-profile',
    readonly [SomaCommerceProfileUpdate],
    Awaited<ReturnType<SomaCommerceService['updateProfile']>>
  >('soma-commerce:update-profile', somaCommerceUpdateProfileContract),
  exportAccount: defineApplicationCommand<
    'soma-commerce:export-account',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['exportAccount']>>
  >('soma-commerce:export-account', somaCommerceExportAccountContract),
  deleteAccount: defineApplicationCommand<
    'soma-commerce:delete-account',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['deleteAccount']>>
  >('soma-commerce:delete-account', somaCommerceDeleteAccountContract),
  requestAccountDeletionCode: defineApplicationCommand<
    'soma-commerce:request-account-deletion-code',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['requestAccountDeletionCode']>>
  >('soma-commerce:request-account-deletion-code', somaCommerceRequestAccountDeletionCodeContract),
  getAccountDeletion: defineApplicationCommand<
    'soma-commerce:get-account-deletion',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getAccountDeletion']>>
  >('soma-commerce:get-account-deletion', somaCommerceGetAccountDeletionContract),
  cancelAccountDeletion: defineApplicationCommand<
    'soma-commerce:cancel-account-deletion',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['cancelAccountDeletion']>>
  >('soma-commerce:cancel-account-deletion', somaCommerceCancelAccountDeletionContract),
  listDevices: defineApplicationCommand<
    'soma-commerce:list-devices',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['listDevices']>>
  >('soma-commerce:list-devices', somaCommerceListDevicesContract),
  revokeDevice: defineApplicationCommand<
    'soma-commerce:revoke-device',
    readonly [string],
    Awaited<ReturnType<SomaCommerceService['revokeDevice']>>
  >('soma-commerce:revoke-device', somaCommerceRevokeDeviceContract),
  revokeOtherSessions: defineApplicationCommand<
    'soma-commerce:revoke-other-sessions',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['revokeOtherSessions']>>
  >('soma-commerce:revoke-other-sessions', somaCommerceRevokeOtherSessionsContract),
  requestPhoneChangeCode: defineApplicationCommand<
    'soma-commerce:request-phone-change-code',
    readonly [{ phone: string; purpose: 'old_phone' | 'new_phone' }],
    Awaited<ReturnType<SomaCommerceService['requestPhoneChangeCode']>>
  >('soma-commerce:request-phone-change-code', somaCommerceRequestPhoneChangeCodeContract),
  changePhone: defineApplicationCommand<
    'soma-commerce:change-phone',
    readonly [SomaCommercePhoneChangeRequest],
    Awaited<ReturnType<SomaCommerceService['changePhone']>>
  >('soma-commerce:change-phone', somaCommerceChangePhoneContract),
  getRecoveryCodeStatus: defineApplicationCommand<
    'soma-commerce:get-recovery-code-status',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['getRecoveryCodeStatus']>>
  >('soma-commerce:get-recovery-code-status', somaCommerceRecoveryCodeStatusContract),
  issueRecoveryCode: defineApplicationCommand<
    'soma-commerce:issue-recovery-code',
    readonly [],
    Awaited<ReturnType<SomaCommerceService['issueRecoveryCode']>>
  >('soma-commerce:issue-recovery-code', somaCommerceIssueRecoveryCodeContract),
  requestRecoveryCode: defineApplicationCommand<
    'soma-commerce:request-recovery-code',
    readonly [SomaCommerceRecoveryRequest],
    Awaited<ReturnType<SomaCommerceService['requestRecoveryCode']>>
  >('soma-commerce:request-recovery-code', somaCommerceRequestRecoveryCodeContract),
  completeRecovery: defineApplicationCommand<
    'soma-commerce:complete-recovery',
    readonly [SomaCommerceRecoveryCompleteRequest],
    Awaited<ReturnType<SomaCommerceService['completeRecovery']>>
  >('soma-commerce:complete-recovery', somaCommerceCompleteRecoveryContract)
})

export const somaCommerceApplicationCommandGroup = defineApplicationCommandGroup('soma-commerce', [
  commands.getStatus,
  commands.getPublicConfig,
  commands.requestPhoneCode,
  commands.verifyPhoneCode,
  commands.startWechatLogin,
  commands.pollWechatLogin,
  commands.requestWechatBindingCode,
  commands.completeWechatBinding,
  commands.logout,
  commands.listPackages,
  commands.listManagedModels,
  commands.getWallet,
  commands.getBalanceSummary,
  commands.getCaseAccess,
  commands.claimFreeCase,
  commands.createCaseOrder,
  commands.createPackageOrder,
  commands.getOrder,
  commands.cancelOrder,
  commands.listRefundRequests,
  commands.getRefundEligibility,
  commands.requestRefund,
  commands.cancelRefundRequest,
  commands.listInvoiceRequests,
  commands.getInvoiceEligibility,
  commands.requestInvoice,
  commands.cancelInvoiceRequest,
  commands.redeemInvite,
  commands.getMyInviteCode,
  commands.getDailySignStatus,
  commands.claimDailySign,
  commands.redeemCode,
  commands.listAnnouncements,
  commands.getAnnouncementVersion,
  commands.dismissAnnouncement,
  commands.listCampaigns,
  commands.claimCampaign,
  commands.listCampaignSubmissions,
  commands.submitCampaignProof,
  commands.recordGrowthEvent,
  commands.getAccount,
  commands.updateProfile,
  commands.exportAccount,
  commands.deleteAccount,
  commands.requestAccountDeletionCode,
  commands.getAccountDeletion,
  commands.cancelAccountDeletion,
  commands.listDevices,
  commands.revokeDevice,
  commands.revokeOtherSessions,
  commands.requestPhoneChangeCode,
  commands.changePhone,
  commands.getRecoveryCodeStatus,
  commands.issueRecoveryCode,
  commands.requestRecoveryCode,
  commands.completeRecovery
] as const)

const commerceErrorCode = (code: string): ApplicationCommandErrorCode => {
  switch (code) {
    case 'sms_not_configured':
      return 'soma-commerce-sms-not-configured'
    case 'gateway_rejected':
    case 'sms_send_failed':
      return 'soma-commerce-sms-send-failed'
    case 'rate_limited':
    case 'too_many_requests':
    case 'otp_phone_rate_limited':
    case 'otp_ip_rate_limited':
      return 'soma-commerce-rate-limited'
    case 'invalid_code':
    case 'code_expired':
    case 'expired_code':
    case 'too_many_attempts':
    case 'recovery_code_invalid':
      return 'soma-commerce-invalid-code'
    case 'ops_not_configured':
    case 'ops_unreachable':
    case 'ops_invalid_response':
    case 'wechat_login_not_configured':
      return 'soma-commerce-unavailable'
    default:
      return 'command-failed'
  }
}

const withCommerceErrorCode = async <Value>(operation: () => Promise<Value>): Promise<Value> => {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof SomaCommerceError) {
      throw new ApplicationCommandError(commerceErrorCode(error.code), error.message)
    }
    throw error
  }
}

export const registerSomaCommerceApplicationCommands = (
  registrar: ApplicationCommandRegistrar,
  service: SomaCommerceService
): ApplicationCommandInstallation => {
  const scope = registrar.createScope()
  scope.registerGroup(somaCommerceApplicationCommandGroup, {
    'soma-commerce:get-status': () => service.getStatus(),
    'soma-commerce:get-public-config': () => service.getPublicConfig(),
    'soma-commerce:request-phone-code': ({ args }) =>
      withCommerceErrorCode(() => service.requestPhoneCode(args[0])),
    'soma-commerce:verify-phone-code': ({ args }) =>
      withCommerceErrorCode(() =>
        service.verifyPhoneCode(
          args[0].phone,
          args[0].code,
          args[0].termsVersion,
          args[0].privacyVersion
        )
      ),
    'soma-commerce:start-wechat-login': ({ args }) =>
      withCommerceErrorCode(() => service.startWechatLogin(args[0])),
    'soma-commerce:poll-wechat-login': ({ args }) =>
      withCommerceErrorCode(() => service.pollWechatLogin(args[0])),
    'soma-commerce:request-wechat-binding-code': ({ args }) =>
      withCommerceErrorCode(() => service.requestWechatBindingCode(args[0])),
    'soma-commerce:complete-wechat-binding': ({ args }) =>
      withCommerceErrorCode(() => service.completeWechatBinding(args[0])),
    'soma-commerce:logout': async () => {
      await service.logout()
      return { loggedOut: true as const }
    },
    'soma-commerce:list-packages': () => service.listPackages(),
    'soma-commerce:list-managed-models': () => service.listManagedModels(),
    'soma-commerce:get-wallet': () => service.getWallet(),
    'soma-commerce:get-balance-summary': () => service.getBalanceSummary(),
    'soma-commerce:get-case-access': ({ args }) => service.getCaseAccess(args[0], args[1]),
    'soma-commerce:claim-free-case': async ({ args }) => {
      await service.claimFreeCase(args[0], args[1])
      return { claimed: true as const }
    },
    'soma-commerce:create-case-order': ({ args }) => service.createCaseOrder(args[0], args[1]),
    'soma-commerce:create-package-order': ({ args }) => service.createCreditPackageOrder(args[0]),
    'soma-commerce:get-order': ({ args }) => service.getOrder(args[0]),
    'soma-commerce:cancel-order': ({ args }) => service.cancelOrder(args[0]),
    'soma-commerce:list-refund-requests': () => service.listRefundRequests(),
    'soma-commerce:get-refund-eligibility': ({ args }) => service.getRefundEligibility(args[0]),
    'soma-commerce:request-refund': ({ args }) => service.requestRefund(args[0], args[1]),
    'soma-commerce:cancel-refund-request': ({ args }) => service.cancelRefundRequest(args[0]),
    'soma-commerce:list-invoice-requests': () => service.listInvoiceRequests(),
    'soma-commerce:get-invoice-eligibility': ({ args }) => service.getInvoiceEligibility(args[0]),
    'soma-commerce:request-invoice': ({ args }) => service.requestInvoice(args[0], args[1]),
    'soma-commerce:cancel-invoice-request': ({ args }) =>
      service.cancelInvoiceRequest(args[0]),
    'soma-commerce:redeem-invite': ({ args }) => service.redeemInvite(args[0]),
    'soma-commerce:get-my-invite-code': () => service.getMyInviteCode(),
    'soma-commerce:get-daily-sign-status': () => service.getDailySignStatus(),
    'soma-commerce:claim-daily-sign': () => service.claimDailySign(),
    'soma-commerce:redeem-code': ({ args }) => service.redeemCode(args[0]),
    'soma-commerce:list-announcements': () => service.listAnnouncements(),
    'soma-commerce:get-announcement-version': () => service.getAnnouncementVersion(),
    'soma-commerce:dismiss-announcement': ({ args }) => service.dismissAnnouncement(args[0]),
    'soma-commerce:list-campaigns': () => service.listCampaigns(),
    'soma-commerce:claim-campaign': ({ args }) => service.claimCampaign(args[0]),
    'soma-commerce:list-campaign-submissions': () => service.listCampaignSubmissions(),
    'soma-commerce:submit-campaign-proof': ({ args }) =>
      service.submitCampaignProof(args[0], args[1]),
    'soma-commerce:record-growth-event': ({ args }) => service.recordGrowthEvent(args[0]),
    'soma-commerce:get-account': async () => {
      const status = await service.getStatus()
      if (!status.account) throw new Error(status.error ?? '请先登录 Soma 账号。')
      return status.account
    },
    'soma-commerce:update-profile': ({ args }) => service.updateProfile(args[0]),
    'soma-commerce:export-account': () => service.exportAccount(),
    'soma-commerce:delete-account': ({ args }) => service.deleteAccount(args[0]),
    'soma-commerce:request-account-deletion-code': () => service.requestAccountDeletionCode(),
    'soma-commerce:get-account-deletion': () => service.getAccountDeletion(),
    'soma-commerce:cancel-account-deletion': () => service.cancelAccountDeletion(),
    'soma-commerce:list-devices': () => service.listDevices(),
    'soma-commerce:revoke-device': ({ args }) => service.revokeDevice(args[0]),
    'soma-commerce:revoke-other-sessions': () => service.revokeOtherSessions(),
    'soma-commerce:request-phone-change-code': ({ args }) =>
      withCommerceErrorCode(() => service.requestPhoneChangeCode(args[0].phone, args[0].purpose)),
    'soma-commerce:change-phone': ({ args }) =>
      withCommerceErrorCode(() => service.changePhone(args[0])),
    'soma-commerce:get-recovery-code-status': () => service.getRecoveryCodeStatus(),
    'soma-commerce:issue-recovery-code': () => service.issueRecoveryCode(),
    'soma-commerce:request-recovery-code': ({ args }) =>
      withCommerceErrorCode(() => service.requestRecoveryCode(args[0])),
    'soma-commerce:complete-recovery': ({ args }) =>
      withCommerceErrorCode(() => service.completeRecovery(args[0]))
  })
  return scope.complete()
}

import { z } from 'zod'

import { defineApplicationCommandContract } from './application-command-contract'
import {
  somaCommerceAccountSchema,
  somaCommerceAccountDeletionSchema,
  somaCommerceAccountExportSchema,
  somaCommerceAnnouncementDismissResultSchema,
  somaCommerceAnnouncementSchema,
  somaCommerceAnnouncementVersionSchema,
  somaCommerceBalanceSummarySchema,
  somaCommerceCampaignClaimResultSchema,
  somaCommerceCampaignSchema,
  somaCommerceCampaignSubmissionInputSchema,
  somaCommerceCampaignSubmissionSchema,
  somaCommerceCaseAccessSchema,
  somaCommerceCreditPackageSchema,
  somaCommerceDeviceRevocationSchema,
  somaCommerceDeviceSchema,
  somaCommerceDailySignResultSchema,
  somaCommerceDailySignStatusSchema,
  somaCommerceDeletionCodeResultSchema,
  somaCommerceGrowthEventInputSchema,
  somaCommerceGrowthEventResultSchema,
  somaCommerceInviteCodeSchema,
  somaCommerceInviteResultSchema,
  somaCommerceInvoiceEligibilitySchema,
  somaCommerceInvoiceRequestSchema,
  somaCommerceLoginResultSchema,
  somaCommerceManagedModelSchema,
  somaCommerceOrderSchema,
  somaCommerceOtherSessionsRevocationSchema,
  somaCommercePhoneChangeRequestSchema,
  somaCommercePhoneChangeResultSchema,
  somaCommercePhoneCodeResultSchema,
  somaCommerceProfileUpdateSchema,
  somaCommercePublicConfigSchema,
  somaCommerceRecoveryCodeSchema,
  somaCommerceRecoveryCodeStatusSchema,
  somaCommerceRecoveryCompleteRequestSchema,
  somaCommerceRecoveryRequestSchema,
  somaCommerceRedemptionCodeResultSchema,
  somaCommerceRefundEligibilitySchema,
  somaCommerceRefundRequestSchema,
  somaCommerceStatusSchema,
  somaCommerceWechatBindingCodeRequestSchema,
  somaCommerceWechatBindingRequestSchema,
  somaCommerceWechatChallengeRequestSchema,
  somaCommerceWechatChallengeSchema,
  somaCommerceWechatLoginPollSchema,
  somaCommerceWalletSchema
} from './soma-commerce'

const emptyArgs = {
  parse: (value: unknown): readonly [] => {
    if (!Array.isArray(value) || value.length !== 0) throw new Error('Expected no arguments.')
    return [] as const
  }
}

const oneString = (label: string): { parse: (value: unknown) => readonly [string] } => ({
  parse: (value: unknown): readonly [string] => {
    if (
      !Array.isArray(value) ||
      value.length !== 1 ||
      typeof value[0] !== 'string' ||
      !value[0].trim()
    ) {
      throw new Error(`Expected one ${label}.`)
    }
    return [value[0]] as const
  }
})

const caseIdentity = {
  parse: (value: unknown): readonly [string, string] => {
    if (
      !Array.isArray(value) ||
      value.length !== 2 ||
      typeof value[0] !== 'string' ||
      !value[0].trim() ||
      typeof value[1] !== 'string' ||
      !value[1].trim()
    ) {
      throw new Error('Expected a case id and exact case version.')
    }
    return [value[0], value[1]] as const
  }
}

const verifyPhoneRequestSchema = z
  .object({
    phone: z.string().trim().min(5).max(32),
    code: z.string().regex(/^\d{6}$/u),
    termsVersion: z.string().trim().min(1).max(64).optional(),
    privacyVersion: z.string().trim().min(1).max(64).optional()
  })
  .strict()

const loggedOutSchema = z.object({ loggedOut: z.literal(true) }).strict()
const claimedSchema = z.object({ claimed: z.literal(true) }).strict()

export const somaCommerceStatusContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceStatusSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceStatusSchema.parse(value) })

export const somaCommercePublicConfigContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommercePublicConfigSchema.parse>
>(emptyArgs, { parse: (value) => somaCommercePublicConfigSchema.parse(value) })

export const somaCommerceRequestPhoneCodeContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommercePhoneCodeResultSchema.parse>
>(oneString('phone number'), { parse: (value) => somaCommercePhoneCodeResultSchema.parse(value) })

export const somaCommerceVerifyPhoneCodeContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof verifyPhoneRequestSchema.parse>],
  ReturnType<typeof somaCommerceLoginResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw new Error('Expected one login request.')
      return [verifyPhoneRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommerceLoginResultSchema.parse(value) }
)

export const somaCommerceStartWechatLoginContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCommerceWechatChallengeRequestSchema.parse>],
  ReturnType<typeof somaCommerceWechatChallengeSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw new Error('Expected one WeChat login request.')
      return [somaCommerceWechatChallengeRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommerceWechatChallengeSchema.parse(value) }
)

export const somaCommercePollWechatLoginContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceWechatLoginPollSchema.parse>
>(
  oneString('WeChat login challenge id'),
  { parse: (value) => somaCommerceWechatLoginPollSchema.parse(value) }
)

export const somaCommerceRequestWechatBindingCodeContract =
  defineApplicationCommandContract<
    readonly [ReturnType<typeof somaCommerceWechatBindingCodeRequestSchema.parse>],
    ReturnType<typeof somaCommercePhoneCodeResultSchema.parse>
  >(
    {
      parse: (value) => {
        if (!Array.isArray(value) || value.length !== 1)
          throw new Error('Expected one WeChat binding-code request.')
        return [somaCommerceWechatBindingCodeRequestSchema.parse(value[0])] as const
      }
    },
    { parse: (value) => somaCommercePhoneCodeResultSchema.parse(value) }
  )

export const somaCommerceCompleteWechatBindingContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCommerceWechatBindingRequestSchema.parse>],
  ReturnType<typeof somaCommerceLoginResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw new Error('Expected one WeChat binding request.')
      return [somaCommerceWechatBindingRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommerceLoginResultSchema.parse(value) }
)

export const somaCommerceLogoutContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof loggedOutSchema.parse>
>(emptyArgs, { parse: (value) => loggedOutSchema.parse(value) })

export const somaCommerceListPackagesContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceCreditPackageSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceCreditPackageSchema).parse(value) })

export const somaCommerceListManagedModelsContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceManagedModelSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceManagedModelSchema).parse(value) })

export const somaCommerceWalletContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceWalletSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceWalletSchema.parse(value) })

export const somaCommerceBalanceSummaryContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceBalanceSummarySchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceBalanceSummarySchema.parse(value) })

export const somaCommerceCaseAccessContract = defineApplicationCommandContract<
  readonly [string, string],
  ReturnType<typeof somaCommerceCaseAccessSchema.parse>
>(caseIdentity, { parse: (value) => somaCommerceCaseAccessSchema.parse(value) })

export const somaCommerceClaimFreeCaseContract = defineApplicationCommandContract<
  readonly [string, string],
  ReturnType<typeof claimedSchema.parse>
>(caseIdentity, { parse: (value) => claimedSchema.parse(value) })

export const somaCommerceCreateCaseOrderContract = defineApplicationCommandContract<
  readonly [string, string],
  ReturnType<typeof somaCommerceOrderSchema.parse>
>(caseIdentity, { parse: (value) => somaCommerceOrderSchema.parse(value) })

export const somaCommerceCreatePackageOrderContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceOrderSchema.parse>
>(oneString('credit package id'), { parse: (value) => somaCommerceOrderSchema.parse(value) })

export const somaCommerceGetOrderContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceOrderSchema.parse>
>(oneString('order id'), { parse: (value) => somaCommerceOrderSchema.parse(value) })

export const somaCommerceCancelOrderContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceOrderSchema.parse>
>(oneString('order id'), { parse: (value) => somaCommerceOrderSchema.parse(value) })

export const somaCommerceListRefundRequestsContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceRefundRequestSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceRefundRequestSchema).parse(value) })

export const somaCommerceGetRefundEligibilityContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceRefundEligibilitySchema.parse>
>(oneString('order id'), { parse: (value) => somaCommerceRefundEligibilitySchema.parse(value) })

export const somaCommerceRequestRefundContract = defineApplicationCommandContract<
  readonly [string, string],
  ReturnType<typeof somaCommerceRefundRequestSchema.parse>
>(
  {
    parse: (value) => {
      if (
        !Array.isArray(value) ||
        value.length !== 2 ||
        typeof value[0] !== 'string' ||
        !value[0].trim() ||
        typeof value[1] !== 'string' ||
        value[1].trim().length < 5
      ) {
        throw new Error('Expected an order id and a refund reason.')
      }
      return [value[0], value[1]] as const
    }
  },
  { parse: (value) => somaCommerceRefundRequestSchema.parse(value) }
)

export const somaCommerceCancelRefundRequestContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceRefundRequestSchema.parse>
>(oneString('refund request id'), {
  parse: (value) => somaCommerceRefundRequestSchema.parse(value)
})

const invoiceRequestInputSchema = z
  .object({
    invoiceType: z.enum(['personal', 'company']),
    title: z.string().trim().min(1).max(200),
    taxId: z.string().trim().min(1).max(64).optional(),
    email: z.string().trim().email().max(320),
    note: z.string().trim().max(500).optional()
  })
  .strict()

export const somaCommerceListInvoiceRequestsContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceInvoiceRequestSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceInvoiceRequestSchema).parse(value) })

export const somaCommerceGetInvoiceEligibilityContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceInvoiceEligibilitySchema.parse>
>(oneString('order id'), { parse: (value) => somaCommerceInvoiceEligibilitySchema.parse(value) })

export const somaCommerceRequestInvoiceContract = defineApplicationCommandContract<
  readonly [string, ReturnType<typeof invoiceRequestInputSchema.parse>],
  ReturnType<typeof somaCommerceInvoiceRequestSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== 'string') {
        throw new Error('Expected an order id and invoice details.')
      }
      return [value[0], invoiceRequestInputSchema.parse(value[1])] as const
    }
  },
  { parse: (value) => somaCommerceInvoiceRequestSchema.parse(value) }
)

export const somaCommerceCancelInvoiceRequestContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceInvoiceRequestSchema.parse>
>(oneString('invoice request id'), {
  parse: (value) => somaCommerceInvoiceRequestSchema.parse(value)
})

export const somaCommerceRedeemInviteContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceInviteResultSchema.parse>
>(oneString('invite code'), { parse: (value) => somaCommerceInviteResultSchema.parse(value) })

export const somaCommerceMyInviteCodeContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceInviteCodeSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceInviteCodeSchema.parse(value) })

export const somaCommerceDailySignStatusContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceDailySignStatusSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceDailySignStatusSchema.parse(value) })

export const somaCommerceClaimDailySignContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceDailySignResultSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceDailySignResultSchema.parse(value) })

export const somaCommerceRedeemCodeContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceRedemptionCodeResultSchema.parse>
>(oneString('redemption code'), {
  parse: (value) => somaCommerceRedemptionCodeResultSchema.parse(value)
})

export const somaCommerceListAnnouncementsContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceAnnouncementSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceAnnouncementSchema).parse(value) })

export const somaCommerceAnnouncementVersionContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceAnnouncementVersionSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceAnnouncementVersionSchema.parse(value) })

export const somaCommerceDismissAnnouncementContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceAnnouncementDismissResultSchema.parse>
>(oneString('announcement id'), {
  parse: (value) => somaCommerceAnnouncementDismissResultSchema.parse(value)
})

export const somaCommerceListCampaignsContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceCampaignSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceCampaignSchema).parse(value) })

export const somaCommerceClaimCampaignContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceCampaignClaimResultSchema.parse>
>(oneString('campaign id'), {
  parse: (value) => somaCommerceCampaignClaimResultSchema.parse(value)
})

export const somaCommerceListCampaignSubmissionsContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceCampaignSubmissionSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceCampaignSubmissionSchema).parse(value) })

export const somaCommerceSubmitCampaignProofContract = defineApplicationCommandContract<
  readonly [string, ReturnType<typeof somaCommerceCampaignSubmissionInputSchema.parse>],
  ReturnType<typeof somaCommerceCampaignSubmissionSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 2) {
        throw new Error('Expected a campaign id and submission evidence.')
      }
      if (typeof value[0] !== 'string' || !z.string().uuid().safeParse(value[0]).success) {
        throw new Error('Expected a campaign id.')
      }
      return [value[0], somaCommerceCampaignSubmissionInputSchema.parse(value[1])] as const
    }
  },
  { parse: (value) => somaCommerceCampaignSubmissionSchema.parse(value) }
)

export const somaCommerceRecordGrowthEventContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCommerceGrowthEventInputSchema.parse>],
  ReturnType<typeof somaCommerceGrowthEventResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1) {
        throw new Error('Expected one growth event.')
      }
      return [somaCommerceGrowthEventInputSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommerceGrowthEventResultSchema.parse(value) }
)

export const somaCommerceAccountContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceAccountSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceAccountSchema.parse(value) })

export const somaCommerceUpdateProfileContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCommerceProfileUpdateSchema.parse>],
  ReturnType<typeof somaCommerceAccountSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1) {
        throw new Error('Expected one profile update.')
      }
      return [somaCommerceProfileUpdateSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommerceAccountSchema.parse(value) }
)

export const somaCommerceExportAccountContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceAccountExportSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceAccountExportSchema.parse(value) })

export const somaCommerceDeleteAccountContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceAccountDeletionSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1) {
        throw new Error('Expected one account deletion verification code.')
      }
      return [z.string().regex(/^\d{6}$/u).parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommerceAccountDeletionSchema.parse(value) }
)

export const somaCommerceRequestAccountDeletionCodeContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceDeletionCodeResultSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceDeletionCodeResultSchema.parse(value) })

export const somaCommerceCancelAccountDeletionContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceAccountDeletionSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceAccountDeletionSchema.parse(value) })

export const somaCommerceGetAccountDeletionContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceAccountDeletionSchema.parse> | null
>(emptyArgs, {
  parse: (value) =>
    value === null ? null : somaCommerceAccountDeletionSchema.parse(value)
})

export const somaCommerceListDevicesContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceDeviceSchema.parse>[]
>(emptyArgs, { parse: (value) => z.array(somaCommerceDeviceSchema).parse(value) })

export const somaCommerceRevokeDeviceContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCommerceDeviceRevocationSchema.parse>
>(oneString('device id'), { parse: (value) => somaCommerceDeviceRevocationSchema.parse(value) })

export const somaCommerceRevokeOtherSessionsContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceOtherSessionsRevocationSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceOtherSessionsRevocationSchema.parse(value) })

const phoneChangeCodeRequestSchema = z
  .object({
    phone: z.string().trim().min(5).max(32),
    purpose: z.enum(['old_phone', 'new_phone'])
  })
  .strict()

export const somaCommerceRequestPhoneChangeCodeContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof phoneChangeCodeRequestSchema.parse>],
  ReturnType<typeof somaCommercePhoneCodeResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw new Error('Expected one phone change code request.')
      return [phoneChangeCodeRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommercePhoneCodeResultSchema.parse(value) }
)

export const somaCommerceChangePhoneContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCommercePhoneChangeRequestSchema.parse>],
  ReturnType<typeof somaCommercePhoneChangeResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw new Error('Expected one phone change request.')
      return [somaCommercePhoneChangeRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommercePhoneChangeResultSchema.parse(value) }
)

export const somaCommerceRecoveryCodeStatusContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceRecoveryCodeStatusSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceRecoveryCodeStatusSchema.parse(value) })

export const somaCommerceIssueRecoveryCodeContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCommerceRecoveryCodeSchema.parse>
>(emptyArgs, { parse: (value) => somaCommerceRecoveryCodeSchema.parse(value) })

export const somaCommerceRequestRecoveryCodeContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCommerceRecoveryRequestSchema.parse>],
  ReturnType<typeof somaCommercePhoneCodeResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw new Error('Expected one account recovery request.')
      return [somaCommerceRecoveryRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommercePhoneCodeResultSchema.parse(value) }
)

export const somaCommerceCompleteRecoveryContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCommerceRecoveryCompleteRequestSchema.parse>],
  ReturnType<typeof somaCommerceLoginResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw new Error('Expected one account recovery completion request.')
      return [somaCommerceRecoveryCompleteRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCommerceLoginResultSchema.parse(value) }
)

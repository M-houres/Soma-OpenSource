import { z } from 'zod'

export const somaCommerceAccountSchema = z
  .object({
    id: z.string().uuid(),
    phone: z.string().min(5).max(32),
    status: z.enum(['active', 'banned', 'deletion_pending']),
    displayName: z.string().nullable().optional(),
    phoneVerifiedAt: z.string().nullable().optional(),
    createdAt: z.string(),
    balance: z.number().int().nonnegative(),
    balanceUnit: z.literal('SOMA_POINTS')
  })
  .strict()

export type SomaCommerceAccount = z.infer<typeof somaCommerceAccountSchema>

export const somaCommerceProfileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(40).nullable()
  })
  .strict()

export type SomaCommerceProfileUpdate = z.infer<typeof somaCommerceProfileUpdateSchema>

export const somaCommerceStatusSchema = z
  .object({
    configured: z.boolean(),
    reachable: z.boolean(),
    authenticated: z.boolean(),
    account: somaCommerceAccountSchema.optional(),
    error: z.string().optional()
  })
  .strict()

export type SomaCommerceStatus = z.infer<typeof somaCommerceStatusSchema>

export const somaCommercePhoneCodeResultSchema = z
  .object({
    accepted: z.boolean(),
    expiresInSeconds: z.number().int().positive(),
    resendInSeconds: z.number().int().nonnegative()
  })
  .strict()

export type SomaCommercePhoneCodeResult = z.infer<typeof somaCommercePhoneCodeResultSchema>

export const somaCommerceWechatChallengeRequestSchema = z
  .object({
    termsVersion: z.string().trim().min(1).max(64).optional(),
    privacyVersion: z.string().trim().min(1).max(64).optional()
  })
  .strict()

export type SomaCommerceWechatChallengeRequest = z.infer<
  typeof somaCommerceWechatChallengeRequestSchema
>

export const somaCommerceWechatChallengeSchema = z
  .object({
    challengeId: z.string().uuid(),
    authUrl: z.string().url(),
    expiresAt: z.string()
  })
  .strict()

export type SomaCommerceWechatChallenge = z.infer<typeof somaCommerceWechatChallengeSchema>

const somaCommerceWechatLoginCompleteSchema = z
  .object({
    status: z.literal('complete'),
    expiresAt: z.string(),
    account: somaCommerceAccountSchema,
    isNewUser: z.boolean(),
    trialPointsGranted: z.number().int().nonnegative()
  })
  .strict()

export const somaCommerceWechatLoginPollSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending'), expiresAt: z.string() }).strict(),
  z.object({ status: z.literal('needs_phone'), expiresAt: z.string() }).strict(),
  z.object({ status: z.literal('expired') }).strict(),
  somaCommerceWechatLoginCompleteSchema
])

export type SomaCommerceWechatLoginPoll = z.infer<
  typeof somaCommerceWechatLoginPollSchema
>

export type SomaCommerceWechatLoginComplete = z.infer<
  typeof somaCommerceWechatLoginCompleteSchema
>

export const somaCommerceWechatBindingCodeRequestSchema = z
  .object({
    challengeId: z.string().uuid(),
    phone: z.string().min(5).max(32)
  })
  .strict()

export type SomaCommerceWechatBindingCodeRequest = z.infer<
  typeof somaCommerceWechatBindingCodeRequestSchema
>

export const somaCommerceWechatBindingRequestSchema = z
  .object({
    challengeId: z.string().uuid(),
    phone: z.string().min(5).max(32),
    code: z.string().regex(/^\d{6}$/u)
  })
  .strict()

export type SomaCommerceWechatBindingRequest = z.infer<
  typeof somaCommerceWechatBindingRequestSchema
>

export const somaCommerceLoginResultSchema = z
  .object({
    account: somaCommerceAccountSchema,
    isNewUser: z.boolean(),
    trialPointsGranted: z.number().int().nonnegative()
  })
  .strict()

export type SomaCommerceLoginResult = z.infer<typeof somaCommerceLoginResultSchema>

export const somaCommerceAccountExportSchema = z.record(z.string(), z.unknown())

export type SomaCommerceAccountExport = z.infer<typeof somaCommerceAccountExportSchema>

export const somaCommerceAccountDeletionSchema = z
  .object({
    requestId: z.string().uuid(),
    status: z.enum(['pending', 'cancelled', 'finalized']),
    requestedAt: z.string(),
    finalizeAt: z.string(),
    cancelledAt: z.string().nullable(),
    finalizedAt: z.string().nullable(),
    forfeitedPoints: z.number().int().nonnegative(),
    deletionId: z.string().uuid().nullable(),
    retention: z.record(z.string(), z.unknown())
  })
  .strict()

export type SomaCommerceAccountDeletion = z.infer<typeof somaCommerceAccountDeletionSchema>

export const somaCommerceDeletionCodeResultSchema = z
  .object({
    accepted: z.boolean(),
    maskedPhone: z.string().min(3).max(32),
    expiresInSeconds: z.number().int().positive(),
    resendInSeconds: z.number().int().nonnegative()
  })
  .strict()

export type SomaCommerceDeletionCodeResult = z.infer<typeof somaCommerceDeletionCodeResultSchema>

export const somaCommerceDeviceSchema = z
  .object({
    id: z.string().uuid(),
    platform: z.enum(['windows', 'macos', 'linux', 'unknown']),
    appVersion: z.string().nullable().optional(),
    lastSeenAt: z.string(),
    revokedAt: z.string().nullable().optional(),
    createdAt: z.string(),
    activeSessionCount: z.number().int().nonnegative()
  })
  .strict()

export type SomaCommerceDevice = z.infer<typeof somaCommerceDeviceSchema>

export const somaCommerceDeviceRevocationSchema = z
  .object({
    deviceId: z.string().uuid(),
    revokedSessions: z.number().int().nonnegative(),
    alreadyRevoked: z.boolean()
  })
  .strict()

export type SomaCommerceDeviceRevocation = z.infer<typeof somaCommerceDeviceRevocationSchema>

export const somaCommerceOtherSessionsRevocationSchema = z
  .object({
    revokedSessions: z.number().int().nonnegative()
  })
  .strict()

export type SomaCommerceOtherSessionsRevocation = z.infer<
  typeof somaCommerceOtherSessionsRevocationSchema
>

export const somaCommercePhoneRecoveryPurposeSchema = z.enum(['old_phone', 'new_phone'])

export type SomaCommercePhoneRecoveryPurpose = z.infer<
  typeof somaCommercePhoneRecoveryPurposeSchema
>

export const somaCommercePhoneChangeRequestSchema = z
  .object({
    currentPhoneCode: z.string().regex(/^\d{6}$/u),
    newPhone: z.string().min(5).max(32),
    newPhoneCode: z.string().regex(/^\d{6}$/u)
  })
  .strict()

export type SomaCommercePhoneChangeRequest = z.infer<typeof somaCommercePhoneChangeRequestSchema>

export const somaCommercePhoneChangeResultSchema = z
  .object({
    phone: z.string().min(5).max(32)
  })
  .strict()

export type SomaCommercePhoneChangeResult = z.infer<typeof somaCommercePhoneChangeResultSchema>

export const somaCommerceRecoveryCodeStatusSchema = z
  .object({
    active: z.boolean(),
    createdAt: z.string().nullable()
  })
  .strict()

export type SomaCommerceRecoveryCodeStatus = z.infer<typeof somaCommerceRecoveryCodeStatusSchema>

export const somaCommerceRecoveryCodeSchema = z
  .object({
    code: z.string().min(8).max(64),
    createdAt: z.string()
  })
  .strict()

export type SomaCommerceRecoveryCode = z.infer<typeof somaCommerceRecoveryCodeSchema>

export const somaCommerceRecoveryRequestSchema = z
  .object({
    recoveryCode: z.string().min(8).max(64),
    phone: z.string().min(5).max(32)
  })
  .strict()

export type SomaCommerceRecoveryRequest = z.infer<typeof somaCommerceRecoveryRequestSchema>

export const somaCommerceRecoveryCompleteRequestSchema = somaCommerceRecoveryRequestSchema
  .extend({ code: z.string().regex(/^\d{6}$/u) })
  .strict()

export type SomaCommerceRecoveryCompleteRequest = z.infer<
  typeof somaCommerceRecoveryCompleteRequestSchema
>

export const somaCommerceCreditPackageSchema = z
  .object({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    description: z.string().nullable().optional(),
    priceCents: z.number().int().nonnegative(),
    currency: z.literal('CNY'),
    points: z.number().int().positive(),
    isActive: z.boolean(),
    sortOrder: z.number().int(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional()
  })
  .passthrough()

export type SomaCommerceCreditPackage = z.infer<typeof somaCommerceCreditPackageSchema>

// Public model facts only. Provider cost rates, internal ids, upstream endpoints, credentials and
// pricing multipliers must never cross this boundary.
export const somaCommerceManagedModelSchema = z
  .object({
    modelKey: z.string().min(1),
    displayName: z.string().min(1),
    inputPointsPerMillion: z.number().nonnegative(),
    cachedInputPointsPerMillion: z.number().nonnegative(),
    outputPointsPerMillion: z.number().nonnegative(),
    effectiveAt: z.string().min(1),
    contextWindow: z.number().int().positive().optional(),
    maxOutputTokens: z.number().int().positive().optional(),
    supportsImageInput: z.boolean().optional(),
    supportsToolCalls: z.boolean().optional(),
    supportsStreaming: z.boolean().optional()
  })
  .strict()

export type SomaCommerceManagedModel = z.infer<typeof somaCommerceManagedModelSchema>

// Keep managed requests within the gateway's default per-call ceiling. Reasoning models spend
// output tokens on hidden reasoning before they can emit a tool call or answer, so an 8K ceiling
// truncates otherwise valid turns. Gateway usage is settled from actual tokens and does not hold
// an upfront point balance.
export const SOMA_MANAGED_REQUEST_MAX_OUTPUT_TOKENS = 32_768

export const somaCommerceCaseProductSchema = z
  .object({
    id: z.string().uuid(),
    sku: z.string(),
    caseId: z.string(),
    slug: z.string(),
    title: z.string(),
    summary: z.string(),
    description: z.string(),
    accessType: z.enum(['free', 'paid']),
    priceCents: z.number().int().nonnegative(),
    currency: z.literal('CNY'),
    version: z.string(),
    coverUrl: z.string().url().nullable().optional(),
    isActive: z.boolean(),
    listingStatus: z.enum(['draft', 'published', 'suspended', 'archived']),
    publishedAt: z.string().nullable().optional(),
    archivedAt: z.string().nullable().optional(),
    sortOrder: z.number().int(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional()
  })
  .passthrough()

export type SomaCommerceCaseProduct = z.infer<typeof somaCommerceCaseProductSchema>

export const somaCommerceCaseDownloadCapabilitySchema = z
  .object({
    token: z.string().min(32).max(256),
    headerName: z.literal('x-soma-case-download-capability'),
    expiresAt: z.string()
  })
  .strict()

export type SomaCommerceCaseDownloadCapability = z.infer<
  typeof somaCommerceCaseDownloadCapabilitySchema
>

export const somaCommerceEntitlementSchema = z
  .object({
    id: z.string().uuid(),
    caseProductId: z.string().uuid(),
    caseId: z.string(),
    caseSku: z.string(),
    caseSlug: z.string(),
    caseTitle: z.string(),
    caseVersion: z.string(),
    caseListingStatus: z.enum(['draft', 'published', 'suspended', 'archived']).optional(),
    caseIsActive: z.boolean().optional(),
    caseArchivedAt: z.string().nullable().optional(),
    caseUpdatedAt: z.string().optional(),
    source: z.string(),
    orderId: z.string().uuid().nullable().optional(),
    grantedAt: z.string(),
    revokedAt: z.string().nullable().optional(),
    revokeReason: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .passthrough()

export type SomaCommerceEntitlement = z.infer<typeof somaCommerceEntitlementSchema>

export const somaCommerceLedgerEntrySchema = z
  .object({
    id: z.string(),
    entryType: z.string(),
    amount: z.number().int(),
    balanceAfter: z.number().int(),
    description: z.string().nullable().optional(),
    reason: z.string().optional(),
    referenceType: z.string().nullable().optional(),
    referenceId: z.string().nullable().optional(),
    createdAt: z.string()
  })
  .passthrough()

export type SomaCommerceLedgerEntry = z.infer<typeof somaCommerceLedgerEntrySchema>

export const somaCommerceOrderSchema = z
  .object({
    id: z.string().uuid(),
    orderNo: z.string(),
    kind: z.enum(['credit_package', 'case_product']),
    status: z.string(),
    amountCents: z.number().int().nonnegative(),
    currency: z.literal('CNY'),
    pointsGranted: z.number().int().nonnegative().optional(),
    caseProductId: z.string().uuid().nullable().optional(),
    createdAt: z.string(),
    paidAt: z.string().nullable().optional(),
    payPayload: z.record(z.string(), z.unknown()).nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    expiresAt: z.string().optional()
  })
  .passthrough()

export type SomaCommerceOrder = z.infer<typeof somaCommerceOrderSchema>

export const somaCommerceRefundRequestSchema = z
  .object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
    status: z.enum(['pending', 'approved', 'rejected', 'cancelled', 'completed']),
    reason: z.string(),
    requestedAmountCents: z.number().int().positive(),
    resolutionNote: z.string().nullable(),
    refundId: z.string().uuid().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
    resolvedAt: z.string().nullable(),
    orderNo: z.string().optional(),
    phone: z.string().optional(),
    orderStatus: z.string().optional()
  })
  .strict()

export type SomaCommerceRefundRequest = z.infer<typeof somaCommerceRefundRequestSchema>

export const somaCommerceRefundEligibilitySchema = z
  .object({
    eligible: z.boolean(),
    amountCents: z.number().int().nonnegative(),
    reason: z.enum([
      'eligible',
      'order_not_refundable',
      'refund_window_closed',
      'already_refunded',
      'refund_already_requested'
    ]),
    request: somaCommerceRefundRequestSchema.nullable()
  })
  .strict()

export type SomaCommerceRefundEligibility = z.infer<typeof somaCommerceRefundEligibilitySchema>

export const somaCommerceInvoiceRequestSchema = z
  .object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
    status: z.enum(['pending', 'issued', 'rejected', 'cancelled']),
    invoiceType: z.enum(['personal', 'company']),
    title: z.string(),
    taxId: z.string().nullable(),
    email: z.string(),
    amountCents: z.number().int().positive(),
    note: z.string().nullable(),
    invoiceNumber: z.string().nullable(),
    resolutionNote: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    resolvedAt: z.string().nullable(),
    orderNo: z.string().optional(),
    phone: z.string().optional(),
    orderStatus: z.string().optional()
  })
  .strict()

export type SomaCommerceInvoiceRequest = z.infer<typeof somaCommerceInvoiceRequestSchema>

export const somaCommerceInvoiceEligibilitySchema = z
  .object({
    eligible: z.boolean(),
    amountCents: z.number().int().nonnegative(),
    reason: z.enum([
      'eligible',
      'order_not_invoiceable',
      'invoice_window_closed',
      'already_refunded',
      'invoice_already_requested'
    ]),
    request: somaCommerceInvoiceRequestSchema.nullable()
  })
  .strict()

export type SomaCommerceInvoiceEligibility = z.infer<typeof somaCommerceInvoiceEligibilitySchema>

export const somaCommerceUsageSchema = z
  .object({
    id: z.string(),
    modelKey: z.string(),
    inputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    chargedPoints: z.number().int().nonnegative(),
    providerRequestId: z.string().nullable().optional(),
    reservationId: z.string().optional(),
    projectId: z.string().nullable().optional(),
    sessionId: z.string().nullable().optional(),
    caseId: z.string().nullable().optional(),
    callId: z.string().nullable().optional(),
    frameworkId: z.string().nullable().optional(),
    createdAt: z.string()
  })
  .passthrough()

export type SomaCommerceUsage = z.infer<typeof somaCommerceUsageSchema>

export const somaCommerceWalletSchema = z
  .object({
    account: somaCommerceAccountSchema,
    packages: z.array(somaCommerceCreditPackageSchema),
    ledger: z.array(somaCommerceLedgerEntrySchema),
    orders: z.array(somaCommerceOrderSchema),
    entitlements: z.array(somaCommerceEntitlementSchema),
    usage: z.array(somaCommerceUsageSchema)
  })
  .strict()

export type SomaCommerceWallet = z.infer<typeof somaCommerceWalletSchema>

export const somaCommerceCaseAccessSchema = z
  .object({
    caseId: z.string(),
    access: z.enum([
      'login-required',
      'entitled',
      'claimable-free',
      'purchase-required',
      'not-configured',
      'version-mismatch'
    ]),
    product: somaCommerceCaseProductSchema.optional(),
    entitlement: somaCommerceEntitlementSchema.optional(),
    message: z.string().optional()
  })
  .strict()

export type SomaCommerceCaseAccess = z.infer<typeof somaCommerceCaseAccessSchema>

export const somaCommerceCampaignRewardTierSchema = z
  .object({
    minLikes: z.number().int().nonnegative(),
    points: z.number().int().positive()
  })
  .strict()

export type SomaCommerceCampaignRewardTier = z.infer<typeof somaCommerceCampaignRewardTierSchema>

export const somaCommerceCampaignSchema = z
  .object({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    description: z.string(),
    category: z.enum(['general', 'likes', 'share', 'free_model', 'invite']).default('general'),
    participationMode: z.enum(['instant', 'manual_review']).optional(),
    evidenceRequired: z.boolean().optional(),
    articleUrl: z.string().max(2048).nullable().optional(),
    taskInstructions: z.string().optional(),
    maxSubmissionsPerUser: z.number().int().positive().optional(),
    startsAt: z.string(),
    endsAt: z.string(),
    rewardPoints: z.number().int().nonnegative(),
    rewardTiers: z.array(somaCommerceCampaignRewardTierSchema).optional(),
    rewardCaseProductId: z.string().uuid().nullable().optional(),
    rewardCaseTitle: z.string().nullable().optional(),
    rewardCaseBudgetPoints: z.number().int().nonnegative().optional(),
    claimedBudgetPoints: z.number().int().nonnegative().optional(),
    perUserLimit: z.number().int().positive(),
    rules: z.record(z.string(), z.unknown()).optional()
  })
  .strict()

export type SomaCommerceCampaign = z.infer<typeof somaCommerceCampaignSchema>

export const somaCommerceCampaignSubmissionSchema = z
  .object({
    id: z.string().uuid(),
    campaignId: z.string().uuid(),
    campaignCode: z.string(),
    campaignName: z.string(),
    submissionSequence: z.number().int().positive(),
    status: z.enum(['pending', 'approved', 'rejected', 'revoked']),
    evidenceText: z.string(),
    proofUrl: z.string().url().nullable().optional(),
    riskScore: z.number().int().min(0).max(100),
    riskReasons: z.array(z.object({ code: z.string(), weight: z.number().int().nonnegative() })),
    reviewNote: z.string().nullable().optional(),
    reviewedAt: z.string().nullable().optional(),
    hasScreenshot: z.boolean(),
    rewardId: z.string().uuid().nullable().optional(),
    likeCount: z.number().int().nonnegative().nullable().optional(),
    rewardPoints: z.number().int().nonnegative().optional(),
    tierMinLikes: z.number().int().nonnegative().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string()
  })
  .strict()

export type SomaCommerceCampaignSubmission = z.infer<typeof somaCommerceCampaignSubmissionSchema>

export const somaCommerceCampaignSubmissionInputSchema = z
  .object({
    evidenceText: z.string().trim().min(5).max(2000),
    proofUrl: z.string().trim().url().max(2048).optional(),
    screenshotDataUrl: z.string().trim().max(4_300_000).optional()
  })
  .strict()

export type SomaCommerceCampaignSubmissionInput = z.infer<
  typeof somaCommerceCampaignSubmissionInputSchema
>

export const somaCommerceDailySignStatusSchema = z
  .object({
    enabled: z.boolean(),
    rewardPoints: z.number().int().nonnegative(),
    timezone: z.string(),
    signedToday: z.boolean(),
    signedAt: z.string().nullable(),
    totalSignDays: z.number().int().nonnegative()
  })
  .strict()

export type SomaCommerceDailySignStatus = z.infer<typeof somaCommerceDailySignStatusSchema>

export const somaCommerceDailySignResultSchema = z
  .object({
    status: somaCommerceDailySignStatusSchema,
    pointsGranted: z.number().int().nonnegative(),
    alreadySigned: z.boolean(),
    replayed: z.boolean().optional()
  })
  .strict()

export type SomaCommerceDailySignResult = z.infer<typeof somaCommerceDailySignResultSchema>

export const somaCommerceRedemptionCodeResultSchema = z
  .object({
    redemptionId: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    pointsGranted: z.number().int().nonnegative(),
    balance: z.number().int().nonnegative(),
    replayed: z.boolean().optional()
  })
  .strict()

export type SomaCommerceRedemptionCodeResult = z.infer<
  typeof somaCommerceRedemptionCodeResultSchema
>

export const somaCommerceAnnouncementSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string(),
    message: z.string(),
    level: z.enum(['info', 'warning', 'critical']),
    startsAt: z.string(),
    endsAt: z.string().nullable(),
    dismissible: z.boolean(),
    linkUrl: z.string().url().nullable(),
    audience: z.enum(['all', 'authenticated', 'new_users']),
    newUserWindowDays: z.number().int().positive(),
    dismissed: z.boolean(),
    createdAt: z.string()
  })
  .strict()

export type SomaCommerceAnnouncement = z.infer<typeof somaCommerceAnnouncementSchema>

export const somaCommerceAnnouncementDismissResultSchema = z
  .object({
    dismissed: z.literal(true),
    alreadyDismissed: z.boolean().optional()
  })
  .strict()

export type SomaCommerceAnnouncementDismissResult = z.infer<
  typeof somaCommerceAnnouncementDismissResultSchema
>

export const somaCommerceAnnouncementVersionSchema = z
  .object({ version: z.string().min(1) })
  .strict()

export type SomaCommerceAnnouncementVersion = z.infer<typeof somaCommerceAnnouncementVersionSchema>

export const somaCommerceGrowthEventNameSchema = z.enum([
  'invite_shared',
  'invite_redeemed',
  'campaign_viewed',
  'campaign_submitted',
  'reward_claimed'
])

export type SomaCommerceGrowthEventName = z.infer<typeof somaCommerceGrowthEventNameSchema>

export const somaCommerceGrowthEventInputSchema = z
  .object({
    eventName: somaCommerceGrowthEventNameSchema,
    channel: z.string().trim().min(1).max(64).default('account'),
    metadata: z
      .record(
        z.string().trim().min(1).max(64),
        z.union([z.string().max(200), z.number(), z.boolean()])
      )
      .default({})
  })
  .strict()
  .refine((value) => JSON.stringify(value.metadata).length <= 2048, {
    message: 'Growth event metadata is too large.',
    path: ['metadata']
  })

export type SomaCommerceGrowthEventInput = z.infer<typeof somaCommerceGrowthEventInputSchema>

export const somaCommerceGrowthEventResultSchema = z.object({ recorded: z.literal(true) }).strict()

export type SomaCommerceGrowthEventResult = z.infer<typeof somaCommerceGrowthEventResultSchema>

export const somaCommerceInviteResultSchema = z
  .object({
    redemptionId: z.string().uuid(),
    inviteCode: z.string(),
    inviteeRewardPoints: z.number().int().nonnegative(),
    inviterRewardPoints: z.number().int().nonnegative(),
    pointsGranted: z.number().int().nonnegative().optional(),
    replayed: z.boolean().optional()
  })
  .passthrough()

export type SomaCommerceInviteResult = z.infer<typeof somaCommerceInviteResultSchema>

export const somaCommerceCampaignClaimResultSchema = z
  .object({
    campaignRewardId: z.string().uuid(),
    pointsGranted: z.number().int().nonnegative(),
    caseProductId: z.string().uuid().nullable().optional(),
    caseTitle: z.string().nullable().optional(),
    replayed: z.boolean().optional()
  })
  .passthrough()

export type SomaCommerceCampaignClaimResult = z.infer<typeof somaCommerceCampaignClaimResultSchema>

export const somaCommerceInviteRecordSchema = z
  .object({
    displayName: z.string().nullable(),
    phoneSuffix: z.string().nullable(),
    joinedAt: z.string()
  })
  .strict()

export type SomaCommerceInviteRecord = z.infer<typeof somaCommerceInviteRecordSchema>

export const somaCommerceInviteCodeSchema = z
  .object({
    code: z.string(),
    inviteUrl: z.string().url().nullable().optional(),
    inviteeRewardPoints: z.number().int().nonnegative(),
    inviterRewardPoints: z.number().int().nonnegative(),
    startsAt: z.string(),
    endsAt: z.string().nullable().optional(),
    maxRedemptions: z.number().int().positive().nullable().optional(),
    redeemedCount: z.number().int().nonnegative(),
    invitees: z.array(somaCommerceInviteRecordSchema).optional(),
    shareText: z.string()
  })
  .passthrough()

export type SomaCommerceInviteCode = z.infer<typeof somaCommerceInviteCodeSchema>

export const somaCommerceBalanceSummarySchema = z
  .object({
    balance: z.number().int().nonnegative(),
    reservedPoints: z.number().int().nonnegative(),
    availableBalance: z.number().int().nonnegative(),
    unit: z.literal('SOMA_POINTS'),
    pointsPerYuan: z.number().int().positive(),
    currency: z.literal('CNY'),
    trial: z
      .object({
        pointsGranted: z.number().int().nonnegative(),
        pointsRemaining: z.number().int().nonnegative(),
        expiresAt: z.string(),
        eligibleModelKeys: z.array(z.string()),
        active: z.boolean()
      })
      .nullable()
      .optional()
  })
  .passthrough()

export type SomaCommerceBalanceSummary = z.infer<typeof somaCommerceBalanceSummarySchema>

const somaCommercePublicAnnouncementSchema = z
  .object({
    enabled: z.boolean(),
    level: z.enum(['info', 'warning', 'critical']),
    title: z.string(),
    message: z.string(),
    startsAt: z.string().nullable().optional(),
    endsAt: z.string().nullable().optional(),
    dismissible: z.boolean(),
    linkUrl: z.string().url().nullable().optional(),
    audience: z.enum(['all', 'authenticated', 'new_users']),
    newUserWindowDays: z.number().int().positive()
  })
  .passthrough()

const somaCommerceCustomerServiceSchema = z
  .object({
    email: z.string().email().nullable().optional(),
    wechat: z.string().nullable().optional(),
    wechatGroupQrUrl: z
      .string()
      .url()
      .refine((value) => value.startsWith('https://'), { message: 'Must be an HTTPS URL.' })
      .nullable()
      .optional()
      // A legacy or hand-edited http value must not make the whole public config unparseable.
      .catch(undefined),
    wechatGroupName: z.string().nullable().optional(),
    wechatGroupNote: z.string().nullable().optional(),
    qq: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    workingHours: z.string(),
    responseWindowHours: z.number().int().positive(),
    helpUrl: z.string().url().nullable().optional()
  })
  .passthrough()

const somaCommerceSiteSettingsSchema = z
  .object({
    siteName: z.string(),
    baseUrl: z.string().url().nullable().optional(),
    downloadUrl: z.string().url().nullable().optional(),
    docsUrl: z.string().url().nullable().optional(),
    termsUrl: z.string().url().nullable().optional(),
    privacyUrl: z.string().url().nullable().optional(),
    refundUrl: z.string().url().nullable().optional(),
    termsVersion: z.string().optional(),
    privacyVersion: z.string().optional(),
    maintenanceMode: z.boolean(),
    maintenanceMessage: z.string(),
    allowedPlatforms: z.array(z.string())
  })
  .passthrough()

export const somaCommercePublicConfigSchema = z
  .object({
    announcement: somaCommercePublicAnnouncementSchema.nullable().optional(),
    customerService: somaCommerceCustomerServiceSchema.nullable().optional(),
    features: z.record(z.string(), z.boolean()),
    site: somaCommerceSiteSettingsSchema,
    // Optional operational catalog. Kept unknown here so one malformed entry cannot make the
    // entire public configuration unavailable; the renderer validates it separately and falls
    // back to the bundled catalog.
    resources: z.unknown().optional()
  })
  .passthrough()

export type SomaCommercePublicConfig = z.infer<typeof somaCommercePublicConfigSchema>

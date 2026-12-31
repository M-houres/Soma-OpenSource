import { z } from 'zod'
import { AppError, parseInput } from './errors.js'
import {
  applyCostMultiplierToPoints,
  calculateProviderCostMicros,
  calculateUsagePoints,
  toSafeNumber
} from './money.js'

/**
 * Public balance payloads keep the non-negative contract that released desktop
 * clients validate. The signed debt is exposed separately so new clients can
 * explain an outstanding balance without breaking older parsers.
 */
export function publicBalance(value: bigint): bigint {
  return value > 0n ? value : 0n
}

export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0)
})

export interface Pagination {
  limit: number
  offset: number
}

export function parsePagination(query: unknown): Pagination {
  return parseInput(paginationSchema, query ?? {})
}

export function serializedLedgerRow(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    entryType: row.entry_type,
    amount: toSafeNumber(row.amount as string, 'amount'),
    balanceAfter: toSafeNumber(row.balance_after as string, 'balanceAfter'),
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    description: row.description,
    actorType: row.actor_type,
    metadata: row.metadata,
    createdAt: row.created_at
  }
}

const USER_VISIBLE_LEDGER_REFERENCE_TYPES = new Set([
  'trial',
  'trial_grant',
  'usage',
  'order',
  'invite_redemption',
  'campaign_reward',
  'daily_sign',
  'redemption_code',
  'account_deletion'
])

export function serializedUserLedgerRow(row: Record<string, unknown>): Record<string, unknown> {
  const referenceType = typeof row.reference_type === 'string' ? row.reference_type : null
  const referenceId =
    referenceType !== null &&
    USER_VISIBLE_LEDGER_REFERENCE_TYPES.has(referenceType) &&
    typeof row.reference_id === 'string'
      ? row.reference_id
      : null
  return {
    id: row.id,
    entryType: row.entry_type,
    amount: toSafeNumber(row.amount as string, 'amount'),
    balanceAfter: toSafeNumber(row.balance_after as string, 'balanceAfter'),
    referenceType,
    referenceId,
    description: row.description,
    createdAt: row.created_at
  }
}

export function serializedPackage(row: Record<string, unknown>): Record<string, unknown> {
  const metadata = row.metadata
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    priceCents: toSafeNumber(row.price_cents as string, 'priceCents'),
    currency: row.currency,
    points: toSafeNumber(row.points as string, 'points'),
    isActive: row.is_active,
    paidSalesEnabled:
      typeof metadata === 'object' &&
      metadata !== null &&
      !Array.isArray(metadata) &&
      (metadata as Record<string, unknown>).paidSalesEnabled === true,
    sortOrder: row.sort_order,
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function serializedCaseProduct(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    sku: row.sku,
    caseId: row.case_id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    description: row.description,
    accessType: row.access_type,
    priceCents: toSafeNumber(row.price_cents as string, 'priceCents'),
    currency: row.currency,
    version: row.version,
    coverUrl: row.cover_url,
    isActive: row.is_active,
    listingStatus: row.listing_status,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    sortOrder: row.sort_order,
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

/**
 * Public catalog responses must describe the product without disclosing the
 * signed package locator. Entitled clients receive the full descriptor from
 * an authenticated endpoint after their entitlement is checked.
 */
export function serializedPublicCaseProduct(row: Record<string, unknown>): Record<string, unknown> {
  const serialized = serializedCaseProduct(row)
  const metadata = serialized.metadata
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return serialized
  const publicMetadata = { ...(metadata as Record<string, unknown>) }
  delete publicMetadata.casePackageArtifact
  return { ...serialized, metadata: publicMetadata }
}

export interface ModelPriceSerializationOptions {
  pointsPerYuan?: number
}

function signedRatioBps(numerator: bigint, denominator: bigint): number | null {
  if (denominator <= 0n) return null
  return toSafeNumber((numerator * 10_000n) / denominator, 'marginBps')
}

export function serializedModelPrice(
  row: Record<string, unknown>,
  options: ModelPriceSerializationOptions = {}
): Record<string, unknown> {
  const providerInputCost = row.provider_input_cost_micros_per_million
  const providerCachedInputCost = row.provider_cached_input_cost_micros_per_million
  const providerOutputCost = row.provider_output_cost_micros_per_million
  const inputPoints = BigInt(String(row.input_points_per_million))
  const cachedInputPoints = BigInt(String(row.cached_input_points_per_million))
  const outputPoints = BigInt(String(row.output_points_per_million))
  const multiplier = BigInt(String(row.cost_multiplier_bps ?? 10_000))
  const pointsPerYuan = BigInt(options.pointsPerYuan ?? 1_000)
  if (pointsPerYuan <= 0n) {
    throw new AppError(500, 'invalid_points_per_yuan', 'Points per yuan must be positive.')
  }
  const effectiveAt = row.effective_at ? new Date(String(row.effective_at)) : null
  const effectiveState =
    row.is_active !== true
      ? 'disabled'
      : effectiveAt && effectiveAt.getTime() > Date.now()
        ? 'scheduled'
        : 'live'
  const appliedInputPoints = applyCostMultiplierToPoints(inputPoints, multiplier)
  const appliedCachedInputPoints = applyCostMultiplierToPoints(cachedInputPoints, multiplier)
  const appliedOutputPoints = applyCostMultiplierToPoints(outputPoints, multiplier)
  const revenueMicros = (points: bigint): bigint => (points * 1_000_000n) / pointsPerYuan
  const providerCostRates =
    providerInputCost === null ||
    providerInputCost === undefined ||
    providerCachedInputCost === null ||
    providerCachedInputCost === undefined ||
    providerOutputCost === null ||
    providerOutputCost === undefined
      ? null
      : {
          inputMicrosPerMillion: BigInt(providerInputCost as string),
          cachedInputMicrosPerMillion: BigInt(providerCachedInputCost as string),
          outputMicrosPerMillion: BigInt(providerOutputCost as string)
        }
  const sampleBreakdown = calculateUsagePoints(
    {
      inputPointsPerMillion: inputPoints,
      cachedInputPointsPerMillion: cachedInputPoints,
      outputPointsPerMillion: outputPoints,
      costMultiplierBps: multiplier
    },
    { inputTokens: 1_000n, cachedInputTokens: 0n, outputTokens: 1_000n }
  )
  const sampleRevenueMicros = revenueMicros(sampleBreakdown.totalPoints)
  const sampleProviderCostMicros = providerCostRates
    ? calculateProviderCostMicros(providerCostRates, {
        inputTokens: 1_000n,
        cachedInputTokens: 0n,
        outputTokens: 1_000n
      })
    : null
  const sampleContributionMicros =
    sampleProviderCostMicros === null ? null : sampleRevenueMicros - sampleProviderCostMicros

  return {
    id: row.id,
    modelKey: row.model_key,
    displayName: row.display_name,
    inputPointsPerMillion: toSafeNumber(
      row.input_points_per_million as string,
      'inputPointsPerMillion'
    ),
    cachedInputPointsPerMillion: toSafeNumber(
      row.cached_input_points_per_million as string,
      'cachedInputPointsPerMillion'
    ),
    outputPointsPerMillion: toSafeNumber(
      row.output_points_per_million as string,
      'outputPointsPerMillion'
    ),
    appliedInputPointsPerMillion: toSafeNumber(appliedInputPoints, 'appliedInputPointsPerMillion'),
    appliedCachedInputPointsPerMillion: toSafeNumber(
      appliedCachedInputPoints,
      'appliedCachedInputPointsPerMillion'
    ),
    appliedOutputPointsPerMillion: toSafeNumber(appliedOutputPoints, 'appliedOutputPointsPerMillion'),
    appliedInputRevenueMicrosPerMillion: toSafeNumber(
      revenueMicros(appliedInputPoints),
      'appliedInputRevenueMicrosPerMillion'
    ),
    appliedCachedInputRevenueMicrosPerMillion: toSafeNumber(
      revenueMicros(appliedCachedInputPoints),
      'appliedCachedInputRevenueMicrosPerMillion'
    ),
    appliedOutputRevenueMicrosPerMillion: toSafeNumber(
      revenueMicros(appliedOutputPoints),
      'appliedOutputRevenueMicrosPerMillion'
    ),
    providerCostRates:
      providerInputCost === null ||
      providerInputCost === undefined ||
      providerCachedInputCost === null ||
      providerCachedInputCost === undefined ||
      providerOutputCost === null ||
      providerOutputCost === undefined
        ? null
        : {
            inputMicrosPerMillion: toSafeNumber(
              providerInputCost as string,
              'providerInputCostMicrosPerMillion'
            ),
            cachedInputMicrosPerMillion: toSafeNumber(
              providerCachedInputCost as string,
              'providerCachedInputCostMicrosPerMillion'
            ),
            outputMicrosPerMillion: toSafeNumber(
              providerOutputCost as string,
              'providerOutputCostMicrosPerMillion'
            )
          },
    providerInputCostMicrosPerMillion:
      providerInputCost === null || providerInputCost === undefined
        ? null
        : toSafeNumber(providerInputCost as string, 'providerInputCostMicrosPerMillion'),
    providerCachedInputCostMicrosPerMillion:
      providerCachedInputCost === null || providerCachedInputCost === undefined
        ? null
        : toSafeNumber(
            providerCachedInputCost as string,
            'providerCachedInputCostMicrosPerMillion'
          ),
    providerOutputCostMicrosPerMillion:
      providerOutputCost === null || providerOutputCost === undefined
        ? null
        : toSafeNumber(providerOutputCost as string, 'providerOutputCostMicrosPerMillion'),
    costMultiplierBps: row.cost_multiplier_bps,
    isActive: row.is_active,
    effectiveAt: row.effective_at,
    effectiveState,
    billingPreview: {
      pointsPerYuan: toSafeNumber(pointsPerYuan, 'pointsPerYuan'),
      yuanPerPointMicros: toSafeNumber(
        (1_000_000n + pointsPerYuan - 1n) / pointsPerYuan,
        'yuanPerPointMicros'
      ),
      sampleCall: {
        inputTokens: 1_000,
        cachedInputTokens: 0,
        outputTokens: 1_000,
        chargedPoints: toSafeNumber(sampleBreakdown.totalPoints, 'sampleCallChargedPoints'),
        revenueMicros: toSafeNumber(sampleRevenueMicros, 'sampleCallRevenueMicros'),
        providerCostMicros:
          sampleProviderCostMicros === null
            ? null
            : toSafeNumber(sampleProviderCostMicros, 'sampleCallProviderCostMicros'),
        contributionMicros:
          sampleContributionMicros === null
            ? null
            : toSafeNumber(sampleContributionMicros, 'sampleCallContributionMicros'),
        marginBps:
          sampleContributionMicros === null
            ? null
            : signedRatioBps(sampleContributionMicros, sampleRevenueMicros)
      }
    },
    sampleCallChargedPoints: toSafeNumber(sampleBreakdown.totalPoints, 'sampleCallChargedPoints'),
    sampleCallRevenueMicros: toSafeNumber(sampleRevenueMicros, 'sampleCallRevenueMicros'),
    sampleCallProviderCostMicros:
      sampleProviderCostMicros === null
        ? null
        : toSafeNumber(sampleProviderCostMicros, 'sampleCallProviderCostMicros'),
    sampleCallContributionMicros:
      sampleContributionMicros === null
        ? null
        : toSafeNumber(sampleContributionMicros, 'sampleCallContributionMicros'),
    sampleCallMarginBps:
      sampleContributionMicros === null
        ? null
        : signedRatioBps(sampleContributionMicros, sampleRevenueMicros),
    priceVersionId: row.price_version_id ?? null,
    priceVersionRevision:
      row.price_version_revision === null || row.price_version_revision === undefined
        ? null
        : Number(row.price_version_revision),
    priceChangeReason: row.price_change_reason ?? null,
    priceChangedBy: row.price_changed_by ?? null,
    priceVersionCreatedAt: row.price_version_created_at ?? null,
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

const publicModelMetadata = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const metadata = value as Record<string, unknown>
  const positiveWholeNumber = (candidate: unknown): number | undefined =>
    typeof candidate === 'number' && Number.isSafeInteger(candidate) && candidate > 0
      ? candidate
      : undefined

  return {
    ...(positiveWholeNumber(metadata.contextWindow) === undefined
      ? {}
      : { contextWindow: positiveWholeNumber(metadata.contextWindow) }),
    ...(positiveWholeNumber(metadata.maxOutputTokens) === undefined
      ? {}
      : { maxOutputTokens: positiveWholeNumber(metadata.maxOutputTokens) }),
    ...(typeof metadata.supportsImageInput === 'boolean'
      ? { supportsImageInput: metadata.supportsImageInput }
      : {}),
    ...(typeof metadata.supportsToolCalls === 'boolean'
      ? { supportsToolCalls: metadata.supportsToolCalls }
      : {}),
    ...(typeof metadata.supportsStreaming === 'boolean'
      ? { supportsStreaming: metadata.supportsStreaming }
      : {})
  }
}

/** Exposes only client-selectable model facts; provider economics and internal metadata stay private. */
export function serializedPublicModelPrice(row: Record<string, unknown>): Record<string, unknown> {
  const multiplier = BigInt(String(row.cost_multiplier_bps ?? 10_000))
  return {
    modelKey: row.model_key,
    displayName: row.display_name,
    inputPointsPerMillion: toSafeNumber(
      applyCostMultiplierToPoints(BigInt(String(row.input_points_per_million)), multiplier),
      'inputPointsPerMillion'
    ),
    cachedInputPointsPerMillion: toSafeNumber(
      applyCostMultiplierToPoints(BigInt(String(row.cached_input_points_per_million)), multiplier),
      'cachedInputPointsPerMillion'
    ),
    outputPointsPerMillion: toSafeNumber(
      applyCostMultiplierToPoints(BigInt(String(row.output_points_per_million)), multiplier),
      'outputPointsPerMillion'
    ),
    effectiveAt: row.effective_at,
    ...publicModelMetadata(row.metadata)
  }
}

export function serializedEntitlement(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    caseProductId: row.case_product_id,
    caseId: row.case_id,
    caseSku: row.sku,
    caseSlug: row.slug,
    caseTitle: row.title,
    caseVersion: row.case_version ?? row.version,
    caseListingStatus: row.listing_status,
    caseIsActive: row.is_active,
    caseArchivedAt: row.archived_at ?? null,
    caseUpdatedAt: row.updated_at,
    source: row.source,
    orderId: row.order_id,
    grantedAt: row.granted_at,
    revokedAt: row.revoked_at,
    revokeReason: row.revoke_reason,
    metadata: row.metadata
  }
}

function campaignArticleUrl(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).articleUrl;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function serializedCampaign(
  row: Record<string, unknown>,
  options: { includeOperations?: boolean } = {}
): Record<string, unknown> {
  const rules =
    row.rules && typeof row.rules === "object" && !Array.isArray(row.rules)
      ? (row.rules as Record<string, unknown>)
      : {};
  const rewardTiers = Array.isArray(rules.rewardTiers)
    ? rules.rewardTiers.filter((tier): tier is Record<string, unknown> =>
        Boolean(
          tier &&
            typeof tier === "object" &&
            typeof (tier as Record<string, unknown>).minLikes === "number" &&
            typeof (tier as Record<string, unknown>).points === "number"
        )
      )
    : [];
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    status: row.status,
    category: row.category ?? 'general',
    participationMode: row.participation_mode ?? 'instant',
    evidenceRequired: row.evidence_required === true,
    ...(options.includeOperations
      ? {
          autoReviewMode: row.auto_review_mode ?? 'off',
          autoApproveMaxPoints:
            row.auto_approve_max_points === undefined || row.auto_approve_max_points === null
              ? 5000
              : toSafeNumber(row.auto_approve_max_points as string, 'autoApproveMaxPoints')
        }
      : {}),
    articleUrl: campaignArticleUrl(row.metadata),
    taskInstructions: row.task_instructions ?? '',
    maxSubmissionsPerUser: row.max_submissions_per_user ?? 3,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    rules,
    rewardTiers,
    rewardPoints: toSafeNumber(row.reward_points as string, 'rewardPoints'),
    rewardCaseProductId: row.reward_case_product_id,
    rewardCaseTitle: row.reward_case_title ?? null,
    rewardCaseBudgetPoints:
      row.reward_case_budget_points === undefined || row.reward_case_budget_points === null
        ? 0
        : toSafeNumber(row.reward_case_budget_points as string, 'rewardCaseBudgetPoints'),
    perUserLimit: row.per_user_limit,
    priority: row.priority,
    maxTotalClaims: row.max_total_claims,
    stackableWithInvites: row.stackable_with_invites,
    totalBudgetPoints:
      row.total_budget_points === null
        ? null
        : toSafeNumber(row.total_budget_points as string, 'totalBudgetPoints'),
    claimedPoints: toSafeNumber(row.claimed_points as string, 'claimedPoints'),
    claimedBudgetPoints:
      row.claimed_budget_points === undefined || row.claimed_budget_points === null
        ? 0
        : toSafeNumber(row.claimed_budget_points as string, 'claimedBudgetPoints'),
    claimedCount: row.claimed_count,
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

import { z } from 'zod'
import { AppError } from '../lib/errors.js'
import { assertResourceCatalogSignature } from '../lib/resource-catalog-signature.js'
import { httpUrlStringSchema } from '../lib/safe-url.js'
import type { DatabaseClient } from './transaction.js'

export const trialSettingsSchema = z.object({
  enabled: z.boolean(),
  durationDays: z.number().int().positive(),
  points: z.number().int().nonnegative(),
  eligibleModelKeys: z.array(z.string()).default([])
})

export const commerceSettingsSchema = z.object({
  pointsPerYuan: z.number().int().positive(),
  currency: z.literal('CNY'),
  orderExpiryMinutes: z.number().int().positive(),
  // WeChat Pay's standard merchant fee is 0.6%. Keep this configurable because
  // negotiated rates and refund-fee treatment vary by merchant account.
  paymentFeeBps: z.number().int().min(0).max(10_000).default(60)
})

export const supportSettingsSchema = z.object({
  email: z.string().email().nullable(),
  responseWindowHours: z.number().int().positive(),
  refundPolicy: z.literal('manual_review')
})

export const paidSalesReadinessSchema = z.object({
  enabled: z.boolean(),
  operatorLegalName: z.string().trim().min(1).max(200).nullable(),
  operatorRegisteredAddress: z.string().trim().min(1).max(500).nullable(),
  refundPolicyUrl: httpUrlStringSchema.nullable(),
  privacyRequestUrl: httpUrlStringSchema.nullable(),
  disclosureReviewedAt: z
    .string()
    .trim()
    .max(64)
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: 'Must be a valid ISO date-time.'
    })
    .nullable(),
  disclosureReviewedBy: z.string().trim().min(1).max(200).nullable()
})

const optionalDateString = z
  .string()
  .trim()
  .max(64)
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: 'Must be a valid ISO date-time.'
  })
  .nullable()

export const announcementSettingsSchema = z
  .object({
    enabled: z.boolean(),
    level: z.enum(['info', 'warning', 'critical']),
    title: z.string().trim().max(200),
    message: z.string().trim().max(5000),
    startsAt: optionalDateString,
    endsAt: optionalDateString,
    dismissible: z.boolean(),
    linkUrl: httpUrlStringSchema.nullable(),
    audience: z.enum(['all', 'authenticated', 'new_users']),
    newUserWindowDays: z.number().int().positive().max(365).default(7)
  })
  .refine(
    (value) =>
      !value.startsAt || !value.endsAt || Date.parse(value.endsAt) > Date.parse(value.startsAt),
    { message: 'endsAt must be later than startsAt.', path: ['endsAt'] }
  )

export const customerServiceSettingsSchema = z.object({
  email: z.string().email().nullable(),
  wechat: z.string().trim().max(200).nullable(),
  // The account menu shows a QR code so users can join the WeChat group without
  // leaving the app. Operators host the image and paste its URL here; keeping it
  // optional means older rows keep parsing until the team fills it in.
  // The renderer only allows https images, so reject http here instead of storing a value the
  // client can never display.
  wechatGroupQrUrl: httpUrlStringSchema
    .refine((value) => value.startsWith('https://'), { message: 'Must be an HTTPS URL.' })
    .nullable()
    .optional(),
  wechatGroupName: z.string().trim().max(200).nullable().optional(),
  wechatGroupNote: z.string().trim().max(500).nullable().optional(),
  qq: z.string().trim().max(200).nullable(),
  phone: z.string().trim().max(64).nullable(),
  workingHours: z.string().trim().max(200),
  responseWindowHours: z.number().int().positive(),
  helpUrl: httpUrlStringSchema.nullable()
})

export const featureFlagsSchema = z.object({
  caseStore: z.boolean(),
  skillMarketplace: z.boolean(),
  invitations: z.boolean(),
  campaigns: z.boolean(),
  notifications: z.boolean(),
  scheduledTasks: z.boolean(),
  goalMode: z.boolean().default(false),
  remoteSkillUpdates: z.boolean(),
  computerUse: z.boolean(),
  trial: z.boolean()
})

export const inviteSettingsSchema = z
  .object({
    enabled: z.boolean(),
    userGeneratedEnabled: z.boolean(),
    inviteeRewardPoints: z.number().int().nonnegative(),
    inviterRewardPoints: z.number().int().nonnegative(),
    maxRedemptions: z.number().int().positive().nullable(),
    expiresInDays: z.number().int().positive().nullable(),
    newUserOnly: z.boolean(),
    minAccountAgeDays: z.number().int().nonnegative(),
    maxRedemptionsPerInviter: z.number().int().positive().nullable(),
    stackableWithCampaigns: z.boolean()
  })
  .refine((value) => value.inviteeRewardPoints + value.inviterRewardPoints > 0, {
    message: 'At least one invite reward must be positive.',
    path: ['inviteeRewardPoints']
  })

export const dailySignSettingsSchema = z
  .object({
    enabled: z.boolean(),
    rewardPoints: z.number().int().min(0).max(1_000_000_000_000),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(
        (value) => {
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date())
            return true
          } catch {
            return false
          }
        },
        { message: 'Must be a valid IANA timezone.' }
      )
  })
  .strict()

export const modelBudgetSettingsSchema = z.object({
  enabled: z.boolean(),
  projectPointsLimit: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  sessionPointsLimit: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  casePointsLimit: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  projectTokensLimit: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  sessionTokensLimit: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  caseTokensLimit: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
})

export const siteSettingsSchema = z.object({
  siteName: z.string().trim().min(1).max(100),
  baseUrl: httpUrlStringSchema.nullable(),
  downloadUrl: httpUrlStringSchema.nullable(),
  docsUrl: httpUrlStringSchema.nullable(),
  termsUrl: httpUrlStringSchema.nullable(),
  privacyUrl: httpUrlStringSchema.nullable(),
  refundUrl: httpUrlStringSchema.nullable().optional(),
  maintenanceMode: z.boolean(),
  maintenanceMessage: z.string().trim().max(2000),
  allowedPlatforms: z.array(z.enum(['windows', 'macos', 'linux'])).max(3)
})

// Display-only catalog overlay consumed by Soma desktop. It intentionally uses a loose record for
// database entries here; the client validates the full schema before replacing bundled data.
export const resourceCatalogSettingsSchema = z
  .object({
    version: z.string().trim().min(1).max(128),
    schemaVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    // Must stay in lockstep with the desktop gate. An unparsable value would make every client
    // reject the whole catalog while the operator still sees a successful publish.
    minHostVersion: z
      .string()
      .trim()
      .max(64)
      .regex(
        /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u
      )
      .optional(),
    issuedAt: z.string().trim().max(64).optional(),
    skillGroups: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(128),
            name: z.string().trim().min(1).max(200),
            category: z.string().trim().min(1).max(120),
            skillIds: z.array(z.string().trim().min(1).max(128)).max(4096)
          })
          .strict()
      )
      .max(256)
      .optional(),
    skillPresentation: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(128),
            name: z.string().trim().min(1).max(300),
            description: z.string().max(10000),
            groupId: z.string().trim().min(1).max(128),
            source: z.enum(['preinstalled', 'local', 'cloud'])
          })
          .strict()
      )
      .max(8192)
      .optional(),
    databaseDomains: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(120),
            sourceCategoryIds: z.array(z.string().trim().min(1).max(120)).min(1).max(32),
            zhLabel: z.string().trim().min(1).max(120),
            enLabel: z.string().trim().min(1).max(120),
            zhDescription: z.string().trim().max(500),
            enDescription: z.string().trim().max(500)
          })
          .strict()
      )
      .max(64)
      .optional(),
    databases: z.array(z.record(z.string(), z.unknown())).max(4096).optional(),
    databaseAccess: z
      .array(
        z
          .object({
            databaseId: z.string().trim().min(1).max(64),
            name: z.string().trim().min(1).max(200),
            accessState: z.enum(['direct', 'login', 'application', 'paid', 'directory']),
            readiness: z.string().max(120),
            connectorId: z.string().trim().min(1).max(128).optional(),
            officialHome: z.string().url().max(2048),
            license: z.string().max(5000),
            auth: z.string().max(500),
            capabilities: z.array(z.string().max(500)).max(64),
            lastVerifiedAt: z
              .string()
              .max(64)
              .refine((value) => !Number.isNaN(Date.parse(value)), {
                message: 'Must be a valid ISO date-time.'
              })
              .optional()
          })
          .strict()
      )
      .max(4096)
      .optional(),
    hiddenSkillIds: z.array(z.string().trim().min(1).max(128)).max(8192).optional(),
    revokedSkillIds: z.array(z.string().trim().min(1).max(128)).max(8192).optional(),
    hiddenDatabaseIds: z.array(z.string().trim().min(1).max(64)).max(8192).optional(),
    signature: z
      .object({
        keyId: z.string().trim().min(1).max(128),
        value: z.string().trim().min(40).max(4096)
      })
      .strict()
      .optional()
  })
  .strict()

export type TrialSettings = z.infer<typeof trialSettingsSchema>
export type CommerceSettings = z.infer<typeof commerceSettingsSchema>
export type AnnouncementSettings = z.infer<typeof announcementSettingsSchema>
export type CustomerServiceSettings = z.infer<typeof customerServiceSettingsSchema>
export type PaidSalesReadiness = z.infer<typeof paidSalesReadinessSchema>
export type FeatureFlags = z.infer<typeof featureFlagsSchema>
export type SiteSettings = z.infer<typeof siteSettingsSchema>
export type ResourceCatalogSettings = z.infer<typeof resourceCatalogSettingsSchema>
export type InviteSettings = z.infer<typeof inviteSettingsSchema>
export type DailySignSettings = z.infer<typeof dailySignSettingsSchema>
export type ModelBudgetSettings = z.infer<typeof modelBudgetSettingsSchema>

const systemSettingSchemas: Record<string, z.ZodType> = {
  trial: trialSettingsSchema,
  commerce: commerceSettingsSchema,
  support: supportSettingsSchema,
  paid_sales: paidSalesReadinessSchema,
  announcement: announcementSettingsSchema,
  customer_service: customerServiceSettingsSchema,
  feature_flags: featureFlagsSchema,
  site: siteSettingsSchema,
  invite: inviteSettingsSchema,
  daily_sign: dailySignSettingsSchema,
  model_budget: modelBudgetSettingsSchema,
  resource_catalog: resourceCatalogSettingsSchema
}

export const systemSettingKeys = Object.freeze(Object.keys(systemSettingSchemas))

export function parseSystemSettingValue(key: string, value: unknown): unknown {
  const schema = systemSettingSchemas[key]
  if (!schema) {
    throw new AppError(400, 'unknown_setting', `System setting ${key} is not supported.`)
  }
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw new AppError(400, 'invalid_setting', `System setting ${key} is invalid.`, {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      }))
    })
  }
  if (key === 'resource_catalog') {
    assertResourceCatalogSignature(parsed.data)
  }
  return parsed.data
}

export async function getSetting<T>(
  db: DatabaseClient,
  key: string,
  schema: z.ZodType<T>
): Promise<T | null> {
  const result = await db.query<{ value: unknown }>(
    'SELECT value FROM system_settings WHERE key = $1',
    [key]
  )
  const row = result.rows[0]
  if (!row) return null
  const parsed = schema.safeParse(row.value)
  if (!parsed.success) {
    throw new Error(`System setting ${key} does not match its schema.`)
  }
  return parsed.data
}

export async function getTrialSettings(db: DatabaseClient): Promise<TrialSettings | null> {
  return getSetting(db, 'trial', trialSettingsSchema)
}

export async function getCommerceSettings(db: DatabaseClient): Promise<CommerceSettings> {
  const settings = await getSetting(db, 'commerce', commerceSettingsSchema)
  if (!settings) throw new Error('Required system setting commerce is missing.')
  return settings
}

export async function getAnnouncementSettings(
  db: DatabaseClient
): Promise<AnnouncementSettings | null> {
  return getSetting(db, 'announcement', announcementSettingsSchema)
}

export async function getCustomerServiceSettings(
  db: DatabaseClient
): Promise<CustomerServiceSettings | null> {
  return getSetting(db, 'customer_service', customerServiceSettingsSchema)
}

export async function getPaidSalesReadiness(
  db: DatabaseClient
): Promise<PaidSalesReadiness | null> {
  return getSetting(db, 'paid_sales', paidSalesReadinessSchema)
}

export async function getFeatureFlags(db: DatabaseClient): Promise<FeatureFlags | null> {
  return getSetting(db, 'feature_flags', featureFlagsSchema)
}

export async function getSiteSettings(db: DatabaseClient): Promise<SiteSettings | null> {
  return getSetting(db, 'site', siteSettingsSchema)
}

export async function getResourceCatalogSettings(
  db: DatabaseClient
): Promise<ResourceCatalogSettings | null> {
  const settings = await getSetting(db, 'resource_catalog', resourceCatalogSettingsSchema)
  if (!settings) return null
  try {
    // Rows written before signature enforcement may still exist. Serving one would make every
    // client reject the catalog and silently fall back, so treat it as "no catalog" and keep the
    // rest of the public configuration available.
    assertResourceCatalogSignature(settings)
    return settings
  } catch {
    return null
  }
}

export async function getInviteSettings(db: DatabaseClient): Promise<InviteSettings | null> {
  return getSetting(db, 'invite', inviteSettingsSchema)
}

export async function getDailySignSettings(db: DatabaseClient): Promise<DailySignSettings | null> {
  return getSetting(db, 'daily_sign', dailySignSettingsSchema)
}

export async function getModelBudgetSettings(
  db: DatabaseClient
): Promise<ModelBudgetSettings | null> {
  return getSetting(db, 'model_budget', modelBudgetSettingsSchema)
}

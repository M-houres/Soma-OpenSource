import { z } from 'zod'

// Operational catalog data is display-only. Executable Connector implementations and native
// dependencies still travel with the desktop build; this manifest can change which entries appear,
// how they are grouped and what users are told without shipping a new installer.
export const somaResourceCatalogSignatureSchema = z
  .object({
    keyId: z.string().min(1).max(128),
    // Base64 Ed25519 signature over the canonical payload. The client pins the public key.
    value: z
      .string()
      .min(40)
      .max(4096)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/u)
  })
  .strict()

export const somaResourceSkillGroupSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(200),
    category: z.string().min(1).max(120),
    skillIds: z.array(z.string().min(1).max(128)).max(4096)
  })
  .strict()

export const somaResourceDatabaseSourceSchema = z
  .object({
    id: z.string().min(1).max(64),
    slug: z.string().min(1).max(200),
    name: z.string().min(1).max(200),
    englishName: z.string().max(500),
    category: z.string().min(1).max(120),
    categoryLabel: z.string().max(120),
    resourceType: z.string().max(200),
    priority: z.enum(['P0', 'P1', 'P2']),
    accessMode: z.string().max(200),
    accessState: z.enum(['direct', 'login', 'application', 'paid', 'directory']),
    accessPath: z.enum(['connector', 'browser', 'application', 'paid', 'directory']),
    entryUrl: z.string().url().max(2048),
    authType: z.string().max(500),
    adapterRoute: z.string().max(120),
    dataLevel: z.string().max(200),
    readiness: z.string().max(120),
    lastVerifiedAt: z
      .string()
      .max(64)
      .refine((value) => !Number.isNaN(Date.parse(value)), {
        message: 'Must be a valid ISO date-time.'
      })
      .optional(),
    officialHome: z.string().url().max(2048),
    officialDocs: z.string().url().max(2048).nullable(),
    capabilities: z.array(z.string().max(500)).max(64),
    limitations: z.array(z.string().max(2000)).max(64),
    officialDescription: z.string().max(5000),
    licenseTerms: z.string().max(5000),
    rateLimit: z.string().max(1000),
    credentialStatus: z.string().max(500),
    userAction: z.string().max(2000),
    responseFormats: z.array(z.string().max(200)).max(64),
    dataVolumeHint: z.string().max(200),
    tags: z.array(z.string().max(200)).max(128),
    summary: z.string().max(10000),
    monogram: z.string().min(1).max(8)
  })
  .strict()

export const somaResourceDatabaseDomainSchema = z
  .object({
    id: z.string().min(1).max(120),
    sourceCategoryIds: z.array(z.string().min(1).max(120)).min(1).max(32),
    zhLabel: z.string().min(1).max(120),
    enLabel: z.string().min(1).max(120),
    zhDescription: z.string().max(500),
    enDescription: z.string().max(500)
  })
  .strict()

// 2.0 presentation/access contracts. They are optional so the same parser still accepts every
// signed 1.x catalog. A 2.0 publisher sets schemaVersion=2 and minHostVersion>=2.0.0, so 1.x
// clients reject the payload as a whole instead of partially interpreting new semantics.
export const somaResourceSkillPresentationSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(300),
    description: z.string().max(10000),
    groupId: z.string().min(1).max(128),
    source: z.enum(['preinstalled', 'local', 'cloud'])
  })
  .strict()

export const somaResourceDatabaseAccessSchema = z
  .object({
    databaseId: z.string().min(1).max(64),
    name: z.string().min(1).max(200),
    accessState: z.enum(['direct', 'login', 'application', 'paid', 'directory']),
    readiness: z.string().max(120),
    connectorId: z.string().min(1).max(128).optional(),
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

export const somaResourceCatalogSchema = z
  .object({
    version: z.string().min(1).max(128),
    schemaVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    // Refuse a manifest that depends on fields or behavior this build does not have. Older
    // clients keep their bundled catalog instead of silently interpreting a newer payload.
    minHostVersion: z
      .string()
      .max(64)
      .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u)
      .optional(),
    issuedAt: z
      .string()
      .max(64)
      .refine((value) => !Number.isNaN(Date.parse(value)), {
        message: 'Must be a valid ISO date-time.'
      })
      .optional(),
    skillGroups: z.array(somaResourceSkillGroupSchema).max(256).optional(),
    skillPresentation: z.array(somaResourceSkillPresentationSchema).max(8192).optional(),
    databaseDomains: z.array(somaResourceDatabaseDomainSchema).max(64).optional(),
    databases: z.array(somaResourceDatabaseSourceSchema).max(4096).optional(),
    databaseAccess: z.array(somaResourceDatabaseAccessSchema).max(4096).optional(),
    // Per-entry retirement without republishing a whole new grouping. Omitted entries are also
    // retired because every list in this manifest is a complete snapshot.
    hiddenSkillIds: z.array(z.string().min(1).max(128)).max(8192).optional(),
    revokedSkillIds: z.array(z.string().min(1).max(128)).max(8192).optional(),
    hiddenDatabaseIds: z.array(z.string().min(1).max(64)).max(8192).optional(),
    signature: somaResourceCatalogSignatureSchema.optional()
  })
  .strict()

export type SomaResourceSkillGroup = z.infer<typeof somaResourceSkillGroupSchema>
export type SomaResourceDatabaseSource = z.infer<typeof somaResourceDatabaseSourceSchema>
export type SomaResourceDatabaseDomain = z.infer<typeof somaResourceDatabaseDomainSchema>
export type SomaResourceSkillPresentation = z.infer<typeof somaResourceSkillPresentationSchema>
export type SomaResourceDatabaseAccess = z.infer<typeof somaResourceDatabaseAccessSchema>
export type SomaResourceCatalogSignature = z.infer<typeof somaResourceCatalogSignatureSchema>
export type SomaResourceCatalog = z.infer<typeof somaResourceCatalogSchema>

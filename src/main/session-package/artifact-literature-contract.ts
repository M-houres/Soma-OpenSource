import { z } from 'zod'

const packageIdentity = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/)
const checksum = z.string().regex(/^[a-f0-9]{64}$/)

export const packageArtifactLiteratureManifestSchema = z
  .object({
    artifactVersionId: packageIdentity,
    schemaVersion: z.literal(1),
    styleId: z.string().trim().min(1).max(256),
    locale: z.string().trim().min(2).max(32),
    manifestJson: z
      .string()
      .min(1)
      .max(16 * 1024 * 1024),
    checksum,
    createdAt: z.string().datetime({ offset: true })
  })
  .strict()

export type PackageArtifactLiteratureManifest = z.infer<
  typeof packageArtifactLiteratureManifestSchema
>

export const packageArtifactLiteratureSchema = z
  .object({
    schemaVersion: z.literal(1),
    manifests: z.array(packageArtifactLiteratureManifestSchema).max(10000)
  })
  .strict()

export type PackageArtifactLiterature = z.infer<typeof packageArtifactLiteratureSchema>

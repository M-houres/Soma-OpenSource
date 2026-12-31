import { z } from 'zod'

export const SOMA_CASE_PACKAGE_ARTIFACT_METADATA_KEY = 'casePackageArtifact' as const
export const SOMA_CASE_PACKAGE_MAX_BYTES = 128 * 1024 * 1024

const httpsArtifactUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .refine((value) => {
    try {
      const url = new URL(value)
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.hash &&
        Boolean(url.hostname)
      )
    } catch {
      return false
    }
  }, 'Must be an HTTPS URL without credentials or a fragment.')

export const somaCasePackageArtifactSchema = z
  .object({
    url: httpsArtifactUrlSchema,
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    bytes: z.number().int().positive().max(SOMA_CASE_PACKAGE_MAX_BYTES),
    signatureBase64: z
      .string()
      .min(1)
      .max(8192)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/u),
    signingKeyId: z.string().trim().min(1).max(128)
  })
  .strict()

export type SomaCasePackageArtifact = z.infer<typeof somaCasePackageArtifactSchema>

export type SomaCasePackageArtifactParseResult =
  | Readonly<{ ok: true; value: SomaCasePackageArtifact }>
  | Readonly<{ ok: false; message: string }>

export const parseSomaCasePackageArtifact = (
  metadata: Readonly<Record<string, unknown>> | undefined
): SomaCasePackageArtifactParseResult => {
  const candidate = metadata?.[SOMA_CASE_PACKAGE_ARTIFACT_METADATA_KEY]
  if (candidate === undefined) {
    return {
      ok: false,
      message: 'This case product does not declare a downloadable case package.'
    }
  }
  const parsed = somaCasePackageArtifactSchema.safeParse(candidate)
  if (parsed.success) return { ok: true, value: parsed.data }
  return {
    ok: false,
    message: `The case package descriptor is invalid: ${parsed.error.issues
      .map((issue) => issue.message)
      .join(' ')}`
  }
}

export const somaCasePackageSignaturePayload = (
  identity: Readonly<{ caseId: string; version: string }>,
  artifact: SomaCasePackageArtifact
): Buffer =>
  Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      caseId: identity.caseId,
      version: identity.version,
      url: artifact.url,
      sha256: artifact.sha256,
      bytes: artifact.bytes,
      signingKeyId: artifact.signingKeyId
    }),
    'utf8'
  )

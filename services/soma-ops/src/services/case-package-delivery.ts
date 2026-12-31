import type { DatabaseClient } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'
import type {
  SomaCasePackageStorage,
  StoredCasePackageArtifact
} from './case-package-storage.js'

export type CasePackageDeliveryProduct = Readonly<{
  id: string
  case_id: string
  version: string
  metadata: unknown
}>

export type CasePackageDeliveryFailurePolicy = Readonly<{
  missingArtifactCode?: string
  missingArtifactMessage?: string
  mismatchedHistoryCode?: string
  mismatchedHistoryMessage?: string
}>

export const casePackageArtifactFromMetadata = (
  metadata: unknown
): StoredCasePackageArtifact | undefined => {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return undefined
  const artifact = (metadata as Record<string, unknown>).casePackageArtifact
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) return undefined
  const value = artifact as Record<string, unknown>
  if (
    typeof value.url !== 'string' ||
    typeof value.sha256 !== 'string' ||
    typeof value.bytes !== 'number' ||
    !Number.isSafeInteger(value.bytes) ||
    typeof value.signatureBase64 !== 'string' ||
    typeof value.signingKeyId !== 'string'
  ) {
    return undefined
  }
  return {
    url: value.url,
    sha256: value.sha256,
    bytes: value.bytes,
    signatureBase64: value.signatureBase64,
    signingKeyId: value.signingKeyId
  }
}

export async function assertCasePackageDeliverable(
  client: DatabaseClient,
  product: CasePackageDeliveryProduct,
  storage: SomaCasePackageStorage | null | undefined,
  policy: CasePackageDeliveryFailurePolicy = {}
): Promise<StoredCasePackageArtifact> {
  const artifact = casePackageArtifactFromMetadata(product.metadata)
  if (!artifact) {
    throw new AppError(
      409,
      policy.missingArtifactCode ?? 'case_package_unavailable',
      policy.missingArtifactMessage ?? 'This case has no signed package available for delivery.'
    )
  }
  if (!storage) {
    throw new AppError(
      503,
      'case_package_storage_not_configured',
      'Case package delivery is not configured on this operations service.'
    )
  }
  const history = await client.query(
    `SELECT 1
       FROM case_package_artifacts
      WHERE case_product_id = $1
        AND case_id = $2
        AND version = $3
        AND url = $4
        AND sha256 = $5
        AND bytes = $6
        AND signature_base64 = $7
        AND signing_key_id = $8
      LIMIT 1`,
    [
      product.id,
      product.case_id,
      product.version,
      artifact.url,
      artifact.sha256,
      artifact.bytes,
      artifact.signatureBase64,
      artifact.signingKeyId
    ]
  )
  if (history.rowCount !== 1) {
    throw new AppError(
      409,
      policy.mismatchedHistoryCode ?? 'case_package_unavailable',
      policy.mismatchedHistoryMessage ??
        'The case package does not match an immutable signed artifact.'
    )
  }
  await storage.verifyArtifact({
    caseId: product.case_id,
    version: product.version,
    artifact
  })
  return artifact
}

import { createHash, randomBytes } from 'node:crypto'
import { writeAudit } from '../db/audit.js'
import type { DatabaseClient } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'

export const CASE_PACKAGE_DOWNLOAD_CAPABILITY_HEADER = 'x-soma-case-download-capability'
export const CASE_PACKAGE_DOWNLOAD_CAPABILITY_TTL_MS = 120_000

const FILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,256}$/u

const hashToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex')

const packageFileName = (metadata: unknown): string | undefined => {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return undefined
  const artifact = (metadata as Record<string, unknown>).casePackageArtifact
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) return undefined
  const url = (artifact as Record<string, unknown>).url
  if (typeof url !== 'string') return undefined
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean)
    const fileName = segments.at(-1)
    return fileName && FILE_NAME_PATTERN.test(fileName) ? fileName : undefined
  } catch {
    return undefined
  }
}

type AuditContext = Readonly<{
  ip?: string | null
  userAgent?: string | null
  requestId?: string | null
}>

export type IssuedCasePackageDownloadCapability = Readonly<{
  token: string
  headerName: typeof CASE_PACKAGE_DOWNLOAD_CAPABILITY_HEADER
  expiresAt: string
}>

export async function issueCasePackageDownloadCapability(
  db: DatabaseClient,
  input: Readonly<{
    userId: string
    sessionId: string
    caseId: string
    version: string
    audit: AuditContext
  }>
): Promise<IssuedCasePackageDownloadCapability> {
  const product = await db.query<{ id: string; metadata: unknown }>(
    `SELECT p.id, p.metadata
       FROM case_products p
      WHERE p.case_id = $1
        AND p.version = $2
        AND p.is_active = true
        AND p.listing_status = 'published'
        AND EXISTS (
          SELECT 1
            FROM case_entitlements e
           WHERE e.case_product_id = p.id
             AND e.user_id = $3
             AND e.revoked_at IS NULL
        )
      LIMIT 1`,
    [input.caseId, input.version, input.userId]
  )
  const row = product.rows[0]
  const fileName = packageFileName(row?.metadata)
  if (!row || !fileName) {
    throw new AppError(
      404,
      'case_package_unavailable',
      'No live entitlement grants access to this case package version.'
    )
  }

  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + CASE_PACKAGE_DOWNLOAD_CAPABILITY_TTL_MS)
  await db.query(
    `UPDATE case_package_download_capabilities
        SET revoked_at = now()
      WHERE user_id = $1
        AND session_id = $2
        AND case_product_id = $3
        AND used_at IS NULL
        AND revoked_at IS NULL`,
    [input.userId, input.sessionId, row.id]
  )
  await db.query(
    `INSERT INTO case_package_download_capabilities (
       token_hash, user_id, session_id, case_product_id, file_name, expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6)`,
    [hashToken(token), input.userId, input.sessionId, row.id, fileName, expiresAt]
  )
  await writeAudit(db, {
    actorType: 'user',
    actorId: input.userId,
    action: 'case_package.download.capability_issued',
    resourceType: 'case_package',
    resourceId: row.id,
    metadata: {
      caseId: input.caseId,
      version: input.version,
      fileName,
      expiresAt: expiresAt.toISOString()
    },
    ...input.audit
  })
  return {
    token,
    headerName: CASE_PACKAGE_DOWNLOAD_CAPABILITY_HEADER,
    expiresAt: expiresAt.toISOString()
  }
}

export async function consumeCasePackageDownloadCapability(
  db: DatabaseClient,
  input: Readonly<{
    token: string
    userId: string
    sessionId: string
    fileName: string
    audit: AuditContext
  }>
): Promise<void> {
  if (!TOKEN_PATTERN.test(input.token) || !FILE_NAME_PATTERN.test(input.fileName)) {
    throw new AppError(404, 'case_package_not_found', 'Case package not found.')
  }
  const capability = await db.query<{ id: string; case_product_id: string }>(
    `SELECT c.id, c.case_product_id
       FROM case_package_download_capabilities c
       JOIN case_products p ON p.id = c.case_product_id
      WHERE c.token_hash = $1
        AND c.user_id = $2
        AND c.session_id = $3
        AND c.file_name = $4
        AND c.used_at IS NULL
        AND c.revoked_at IS NULL
        AND c.expires_at > now()
        AND p.is_active = true
        AND p.listing_status = 'published'
        AND EXISTS (
          SELECT 1
            FROM case_entitlements e
           WHERE e.case_product_id = p.id
             AND e.user_id = $2
             AND e.revoked_at IS NULL
        )
        AND right(p.metadata->'casePackageArtifact'->>'url', length($4) + 1) = '/' || $4
      LIMIT 1
      FOR UPDATE OF c`,
    [hashToken(input.token), input.userId, input.sessionId, input.fileName]
  )
  const row = capability.rows[0]
  if (!row) {
    throw new AppError(404, 'case_package_not_found', 'Case package not found.')
  }
  const consumed = await db.query(
    `UPDATE case_package_download_capabilities
        SET used_at = now()
      WHERE id = $1 AND used_at IS NULL
      RETURNING case_product_id`,
    [row.id]
  )
  if (consumed.rowCount !== 1) {
    throw new AppError(404, 'case_package_not_found', 'Case package not found.')
  }
  await writeAudit(db, {
    actorType: 'user',
    actorId: input.userId,
    action: 'case_package.download.consumed',
    resourceType: 'case_package',
    resourceId: row.case_product_id,
    metadata: { fileName: input.fileName },
    ...input.audit
  })
}

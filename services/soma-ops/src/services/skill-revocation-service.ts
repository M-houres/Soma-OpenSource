import { createHash, createPrivateKey, createPublicKey, sign, type KeyObject } from 'node:crypto'
import type { AppConfig } from '../config.js'
import type { DatabaseClient } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'

export const skillRevocationReasons = ['security', 'integrity', 'withdrawn', 'superseded'] as const

export type SkillRevocationReason = (typeof skillRevocationReasons)[number]

export type SkillRevocationEntry = Readonly<{
  id: string
  version: string | null
  reason: SkillRevocationReason
  revokedAt?: string
}>

type WireRevocation = Readonly<{
  id: string
  version: string | null
  reason: SkillRevocationReason
  revoked_at: string
}>

export type SkillRevocationDocument = Readonly<{
  schema_version: 1
  protocol: 'soma-skill-revocations'
  generated_at: string
  previous_revision: string | null
  revocations: WireRevocation[]
  revision: string
}>

export type SignedSkillRevocationDocument = Readonly<{
  document: SkillRevocationDocument
  bytes: string
  signatureBase64: string
  signatureBytes: string
}>

export type SkillRevocationRevision = Readonly<{
  id: string
  revisionNo: number
  revision: string
  previousRevision: string | null
  document: SkillRevocationDocument
  signatureBase64: string
  signingKeyId: string
  changeType: 'publish' | 'rollback'
  rollbackOf: string | null
  description: string
  createdBy: string | null
  createdAt: string
}>

const sha256 = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex')

const normaliseRevocations = (
  entries: readonly SkillRevocationEntry[],
  now: Date
): WireRevocation[] => {
  const seen = new Set<string>()
  return entries
    .map((entry) => {
      const key = `${entry.id}\0${entry.version ?? ''}`
      if (seen.has(key)) {
        throw new AppError(
          400,
          'duplicate_skill_revocation',
          'The same Skill and version cannot appear twice in one revocation revision.'
        )
      }
      seen.add(key)
      return {
        id: entry.id,
        version: entry.version,
        reason: entry.reason,
        revoked_at: entry.revokedAt ?? now.toISOString()
      }
    })
    .sort(
      (left, right) =>
        left.id.localeCompare(right.id) || (left.version ?? '').localeCompare(right.version ?? '')
    )
}

export function createSignedSkillRevocationDocument(input: {
  privateKey: KeyObject
  keyId: string
  revocations: readonly SkillRevocationEntry[]
  previousRevision: string | null
  generatedAt: Date
}): SignedSkillRevocationDocument {
  const body = {
    schema_version: 1 as const,
    protocol: 'soma-skill-revocations' as const,
    generated_at: input.generatedAt.toISOString(),
    previous_revision: input.previousRevision,
    revocations: normaliseRevocations(input.revocations, input.generatedAt)
  }
  const revision = sha256(JSON.stringify(body, null, 2) + '\n')
  const document: SkillRevocationDocument = { ...body, revision }
  const bytes = JSON.stringify(document, null, 2) + '\n'
  const signatureBase64 = sign(null, Buffer.from(bytes, 'utf8'), input.privateKey).toString(
    'base64'
  )
  const publicKey = createPublicKey(input.privateKey)
    .export({ format: 'der', type: 'spki' })
    .toString('base64')
  const signatureBytes =
    JSON.stringify(
      {
        schema_version: 1,
        algorithm: 'ed25519',
        key_id: input.keyId,
        public_key: publicKey,
        signature: signatureBase64
      },
      null,
      2
    ) + '\n'
  return { document, bytes, signatureBase64, signatureBytes }
}

function serializedRevision(row: Record<string, unknown>): SkillRevocationRevision {
  return {
    id: String(row.id),
    revisionNo: Number(row.revision_no),
    revision: String(row.revision),
    previousRevision: row.previous_revision === null ? null : String(row.previous_revision),
    document: JSON.parse(String(row.document)) as SkillRevocationDocument,
    signatureBase64: String(row.signature_base64),
    signingKeyId: String(row.signing_key_id),
    changeType: row.change_type as 'publish' | 'rollback',
    rollbackOf: row.rollback_of === null ? null : String(row.rollback_of),
    description: String(row.description),
    createdBy: row.created_by === null ? null : String(row.created_by),
    createdAt: new Date(String(row.created_at)).toISOString()
  }
}

export class SkillRevocationService {
  private readonly privateKey: KeyObject
  private readonly keyId: string

  constructor(options: { privateKeyPem: string; keyId: string }) {
    this.privateKey = createPrivateKey(options.privateKeyPem)
    this.keyId = options.keyId.trim()
    if (!this.keyId) throw new Error('A Skill revocation signing key id is required.')
  }

  async latest(client: DatabaseClient): Promise<SkillRevocationRevision | null> {
    const result = await client.query(
      `SELECT * FROM skill_marketplace_revocation_revisions
       ORDER BY revision_no DESC LIMIT 1`
    )
    return result.rows[0] ? serializedRevision(result.rows[0]) : null
  }

  async list(client: DatabaseClient, limit = 50): Promise<SkillRevocationRevision[]> {
    const result = await client.query(
      `SELECT * FROM skill_marketplace_revocation_revisions
       ORDER BY revision_no DESC LIMIT $1`,
      [limit]
    )
    return result.rows.map(serializedRevision)
  }

  async byId(client: DatabaseClient, id: string): Promise<SkillRevocationRevision | null> {
    const result = await client.query(
      `SELECT * FROM skill_marketplace_revocation_revisions WHERE id = $1`,
      [id]
    )
    return result.rows[0] ? serializedRevision(result.rows[0]) : null
  }

  async publish(
    client: DatabaseClient,
    input: {
      revocations: readonly SkillRevocationEntry[]
      description?: string
      adminId: string
    }
  ): Promise<SkillRevocationRevision> {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('soma_skill_marketplace_revocations'))"
    )
    const latest = await this.latest(client)
    const signed = createSignedSkillRevocationDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      revocations: input.revocations,
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    })
    return this.insert(client, {
      signed,
      changeType: 'publish',
      rollbackOf: null,
      description: input.description ?? '',
      adminId: input.adminId
    })
  }

  async rollback(
    client: DatabaseClient,
    input: { revisionId: string; description?: string; adminId: string }
  ): Promise<SkillRevocationRevision> {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('soma_skill_marketplace_revocations'))"
    )
    const target = await this.byId(client, input.revisionId)
    if (!target) {
      throw new AppError(
        404,
        'skill_revocation_revision_not_found',
        'Revocation revision not found.'
      )
    }
    const latest = await this.latest(client)
    if (latest && latest.id === target.id) {
      throw new AppError(
        409,
        'skill_revocation_already_current',
        'The selected revocation revision is already current.'
      )
    }
    const revocations = target.document.revocations.map((entry) => ({
      id: entry.id,
      version: entry.version,
      reason: entry.reason,
      revokedAt: entry.revoked_at
    }))
    const signed = createSignedSkillRevocationDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      revocations,
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    })
    return this.insert(client, {
      signed,
      changeType: 'rollback',
      rollbackOf: target.id,
      description: input.description ?? `Rollback to revision ${target.revisionNo}`,
      adminId: input.adminId
    })
  }

  private async insert(
    client: DatabaseClient,
    input: {
      signed: SignedSkillRevocationDocument
      changeType: 'publish' | 'rollback'
      rollbackOf: string | null
      description: string
      adminId: string
    }
  ): Promise<SkillRevocationRevision> {
    const result = await client.query(
      `INSERT INTO skill_marketplace_revocation_revisions (
         revision, previous_revision, document, signature_base64, signing_key_id,
         change_type, rollback_of, description, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        input.signed.document.revision,
        input.signed.document.previous_revision,
        input.signed.bytes,
        input.signed.signatureBase64,
        this.keyId,
        input.changeType,
        input.rollbackOf,
        input.description.slice(0, 1000),
        input.adminId
      ]
    )
    return serializedRevision(result.rows[0])
  }

  signatureFor(revision: SkillRevocationRevision): string {
    const publicKey = createPublicKey(this.privateKey)
      .export({ format: 'der', type: 'spki' })
      .toString('base64')
    return (
      JSON.stringify(
        {
          schema_version: 1,
          algorithm: 'ed25519',
          key_id: revision.signingKeyId,
          public_key: publicKey,
          signature: revision.signatureBase64
        },
        null,
        2
      ) + '\n'
    )
  }
}

export const createSomaSkillRevocationService = (
  config: AppConfig
): SkillRevocationService | null =>
  config.skillMarketplaceSigning ? new SkillRevocationService(config.skillMarketplaceSigning) : null

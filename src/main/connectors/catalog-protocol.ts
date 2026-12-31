import { createPublicKey, verify } from 'node:crypto'
import { z } from 'zod'

import {
  OFFICIAL_MARKETPLACE_TRUST,
  RETIRED_MARKETPLACE_TRUST,
  sha256,
  type MarketplaceTrust
} from '../skill-marketplace/protocol'

const text = (max: number): z.ZodString => z.string().min(1).max(max)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const id = text(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const semver = text(128).regex(
  /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-((?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u
)
const channel = z.enum(['stable', 'canary'])
const datetime = z.string().datetime({ offset: true })
const signatureSchema = z.strictObject({
  schema_version: z.literal(1),
  algorithm: z.literal('ed25519'),
  key_id: text(128),
  public_key: text(1024),
  signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/)
})

const connectorEntrySchema = z.strictObject({
  id,
  version: semver,
  adapter: z.literal('builtin'),
  tool_schema_hash: hash,
  authentication: z.strictObject({
    kind: z.enum(['none', 'api-key']),
    credential_ids: z.array(text(128)).max(64)
  }),
  default_permissions: z.strictObject({
    mode: z.enum(['allow', 'ask']),
    tool_overrides: z
      .array(z.strictObject({ tool_id: text(128), mode: z.enum(['allow', 'ask', 'block']) }))
      .max(512)
  }),
  compatibility: z.strictObject({
    host: z.literal('soma'),
    min_version: semver,
    max_version: semver.nullable(),
    protocol_version: z.literal(1)
  }),
  health: z.enum(['healthy', 'degraded', 'unavailable']),
  tool_ids: z.array(text(128)).max(512)
})

const catalogSchema = z.strictObject({
  schema_version: z.literal(1),
  protocol: z.literal('soma-connector-catalog'),
  channel,
  generated_at: datetime,
  previous_revision: hash.nullable(),
  connectors: z.array(connectorEntrySchema).max(512),
  revision: hash
})

const revocationEntrySchema = z.strictObject({
  id,
  version: semver.nullable(),
  reason: z.enum(['security', 'integrity', 'withdrawn', 'superseded']),
  revoked_at: datetime
})
const revocationsSchema = z.strictObject({
  schema_version: z.literal(1),
  protocol: z.literal('soma-connector-revocations'),
  channel,
  generated_at: datetime,
  previous_revision: hash.nullable(),
  revocations: z.array(revocationEntrySchema).max(10000),
  revision: hash
})

const publicKeys = new Map<string, ReturnType<typeof createPublicKey>>()
const publicKeyFor = (trust: MarketplaceTrust): ReturnType<typeof createPublicKey> => {
  const cacheKey = `${trust.keyId}\0${trust.publicKey}`
  let key = publicKeys.get(cacheKey)
  if (!key) {
    key = createPublicKey({
      key: Buffer.from(trust.publicKey, 'base64'),
      format: 'der',
      type: 'spki'
    })
    publicKeys.set(cacheKey, key)
  }
  return key
}

const json = (bytes: Uint8Array): unknown =>
  JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))

const isRetiredTrust = (trust: MarketplaceTrust): boolean =>
  RETIRED_MARKETPLACE_TRUST.some(
    (retired) => retired.keyId === trust.keyId || retired.publicKey === trust.publicKey
  )

const verifyEnvelope = (
  bytes: Uint8Array,
  signatureBytes: Uint8Array,
  trust: MarketplaceTrust
): void => {
  if (isRetiredTrust(trust)) throw new Error('Revoked connector feed signing key')
  const envelope = signatureSchema.parse(json(signatureBytes))
  if (envelope.key_id !== trust.keyId || envelope.public_key !== trust.publicKey)
    throw new Error('Connector feed signing key mismatch')
  if (!verify(null, bytes, publicKeyFor(trust), Buffer.from(envelope.signature, 'base64')))
    throw new Error('Invalid connector feed signature')
}

const verifyRevision = (
  source: unknown,
  revision: string,
  label: 'Catalog' | 'Revocation'
): void => {
  const { revision: ignored, ...body } = source as { revision: string }
  void ignored
  if (sha256(Buffer.from(JSON.stringify(body, null, 2) + '\n')) !== revision)
    throw new Error(`${label} revision mismatch`)
}

export type ConnectorCatalogDocument = z.infer<typeof catalogSchema>
export type ConnectorCatalogEntry = ConnectorCatalogDocument['connectors'][number]
export type ConnectorRevocationEntry = z.infer<typeof revocationEntrySchema>
export type ConnectorRevocationDocument = z.infer<typeof revocationsSchema>

export const verifyConnectorCatalog = (
  bytes: Uint8Array,
  signatureBytes: Uint8Array,
  trust: MarketplaceTrust = OFFICIAL_MARKETPLACE_TRUST
): ConnectorCatalogDocument => {
  verifyEnvelope(bytes, signatureBytes, trust)
  const source = json(bytes)
  const document = catalogSchema.parse(source)
  verifyRevision(source, document.revision, 'Catalog')
  const seen = new Set<string>()
  for (const connector of document.connectors) {
    if (seen.has(connector.id)) throw new Error('Duplicate connector catalog entry')
    seen.add(connector.id)
    if (connector.version !== `0.0.0+sha256.${connector.tool_schema_hash}`)
      throw new Error('Connector version does not match its tool schema')
    if (new Set(connector.tool_ids).size !== connector.tool_ids.length)
      throw new Error('Duplicate connector tool identity')
  }
  return document
}

export const verifyConnectorRevocations = (
  bytes: Uint8Array,
  signatureBytes: Uint8Array,
  trust: MarketplaceTrust = OFFICIAL_MARKETPLACE_TRUST
): ConnectorRevocationDocument => {
  verifyEnvelope(bytes, signatureBytes, trust)
  const source = json(bytes)
  const document = revocationsSchema.parse(source)
  verifyRevision(source, document.revision, 'Revocation')
  const seen = new Set<string>()
  for (const entry of document.revocations) {
    const key = `${entry.id}\0${entry.version ?? ''}`
    if (seen.has(key)) throw new Error('Duplicate connector revocation')
    seen.add(key)
  }
  return document
}

export { channel as connectorCatalogChannelSchema }

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  type KeyObject
} from "node:crypto";
import type { AppConfig } from "../config.js";
import type { DatabaseClient } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";

export const connectorCatalogChannels = ["stable", "canary"] as const;
export type ConnectorCatalogChannel = (typeof connectorCatalogChannels)[number];

export const connectorRevocationReasons = [
  "security",
  "integrity",
  "withdrawn",
  "superseded"
] as const;
export type ConnectorRevocationReason = (typeof connectorRevocationReasons)[number];

export type ConnectorCatalogEntry = Readonly<{
  id: string;
  version: string;
  adapter: "builtin";
  tool_schema_hash: string;
  authentication: Readonly<{
    kind: "none" | "api-key";
    credential_ids: string[];
  }>;
  default_permissions: Readonly<{
    mode: "allow" | "ask";
    tool_overrides: Array<{ tool_id: string; mode: "allow" | "ask" | "block" }>;
  }>;
  compatibility: Readonly<{
    host: "soma";
    min_version: string;
    max_version: string | null;
    protocol_version: 1;
  }>;
  health: "healthy" | "degraded" | "unavailable";
  tool_ids: string[];
}>;

export type ConnectorCatalogDocument = Readonly<{
  schema_version: 1;
  protocol: "soma-connector-catalog";
  channel: ConnectorCatalogChannel;
  generated_at: string;
  previous_revision: string | null;
  connectors: ConnectorCatalogEntry[];
  revision: string;
}>;

export type ConnectorRevocationEntry = Readonly<{
  id: string;
  version: string | null;
  reason: ConnectorRevocationReason;
  revokedAt?: string;
}>;

type WireConnectorRevocation = Readonly<{
  id: string;
  version: string | null;
  reason: ConnectorRevocationReason;
  revoked_at: string;
}>;

export type ConnectorRevocationDocument = Readonly<{
  schema_version: 1;
  protocol: "soma-connector-revocations";
  channel: ConnectorCatalogChannel;
  generated_at: string;
  previous_revision: string | null;
  revocations: WireConnectorRevocation[];
  revision: string;
}>;

export type ConnectorCatalogRevision = Readonly<{
  id: string;
  revisionNo: number;
  channel: ConnectorCatalogChannel;
  revision: string;
  previousRevision: string | null;
  document: ConnectorCatalogDocument;
  signatureBase64: string;
  signingKeyId: string;
  changeType: "publish" | "promote" | "rollback";
  sourceRevision: string | null;
  description: string;
  createdBy: string | null;
  createdAt: string;
}>;

export type ConnectorRevocationRevision = Readonly<{
  id: string;
  revisionNo: number;
  channel: ConnectorCatalogChannel;
  revision: string;
  previousRevision: string | null;
  document: ConnectorRevocationDocument;
  signatureBase64: string;
  signingKeyId: string;
  changeType: "publish" | "promote" | "rollback";
  sourceRevision: string | null;
  description: string;
  createdBy: string | null;
  createdAt: string;
}>;

type SignedDocument<T> = Readonly<{ document: T; bytes: string; signatureBase64: string }>;
type SignedCatalog = SignedDocument<ConnectorCatalogDocument>;
type SignedRevocations = SignedDocument<ConnectorRevocationDocument>;

const sha256 = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");

const sameStringSet = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((value) => right.includes(value));

const normaliseCatalogEntries = (
  entries: readonly ConnectorCatalogEntry[]
): ConnectorCatalogEntry[] => {
  const seen = new Set<string>();
  return entries
    .map((entry) => {
      if (seen.has(entry.id)) {
        throw new AppError(
          400,
          "duplicate_connector_catalog_entry",
          "The same Connector cannot appear twice in one catalog revision."
        );
      }
      seen.add(entry.id);
      if (entry.version !== `0.0.0+sha256.${entry.tool_schema_hash}`) {
        throw new AppError(
          400,
          "connector_version_hash_mismatch",
          `Connector ${entry.id} must use a version derived from its tool schema hash.`
        );
      }
      if (new Set(entry.tool_ids).size !== entry.tool_ids.length) {
        throw new AppError(
          400,
          "duplicate_connector_tool",
          `Connector ${entry.id} contains duplicate tool identities.`
        );
      }
      if (!sameStringSet(entry.authentication.credential_ids, [...new Set(entry.authentication.credential_ids)])) {
        throw new AppError(
          400,
          "duplicate_connector_credential",
          `Connector ${entry.id} contains duplicate credential identities.`
        );
      }
      return {
        ...entry,
        authentication: {
          ...entry.authentication,
          credential_ids: [...entry.authentication.credential_ids].sort()
        },
        tool_ids: [...entry.tool_ids].sort()
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
};

const normaliseRevocations = (
  entries: readonly ConnectorRevocationEntry[],
  now: Date
): WireConnectorRevocation[] => {
  const seen = new Set<string>();
  return entries
    .map((entry) => {
      const key = `${entry.id}\0${entry.version ?? ""}`;
      if (seen.has(key)) {
        throw new AppError(
          400,
          "duplicate_connector_revocation",
          "The same Connector and version cannot appear twice in one revocation revision."
        );
      }
      seen.add(key);
      return {
        id: entry.id,
        version: entry.version,
        reason: entry.reason,
        revoked_at: entry.revokedAt ?? now.toISOString()
      };
    })
    .sort(
      (left, right) =>
        left.id.localeCompare(right.id) || (left.version ?? "").localeCompare(right.version ?? "")
    );
};

const revocationEntriesFromDocument = (
  document: ConnectorRevocationDocument
): ConnectorRevocationEntry[] =>
  document.revocations.map((entry) => ({
    id: entry.id,
    version: entry.version,
    reason: entry.reason,
    revokedAt: entry.revoked_at
  }));

const signatureEnvelope = (privateKey: KeyObject, keyId: string, signatureBase64: string): string =>
  JSON.stringify(
    {
      schema_version: 1,
      algorithm: "ed25519",
      key_id: keyId,
      public_key: createPublicKey(privateKey)
        .export({ format: "der", type: "spki" })
        .toString("base64"),
      signature: signatureBase64
    },
    null,
    2
  ) + "\n";

export function createSignedConnectorCatalogDocument(input: {
  privateKey: KeyObject;
  keyId: string;
  channel: ConnectorCatalogChannel;
  connectors: readonly ConnectorCatalogEntry[];
  previousRevision: string | null;
  generatedAt: Date;
}): SignedCatalog {
  const body = {
    schema_version: 1 as const,
    protocol: "soma-connector-catalog" as const,
    channel: input.channel,
    generated_at: input.generatedAt.toISOString(),
    previous_revision: input.previousRevision,
    connectors: normaliseCatalogEntries(input.connectors)
  };
  const revision = sha256(JSON.stringify(body, null, 2) + "\n");
  const document: ConnectorCatalogDocument = { ...body, revision };
  const bytes = JSON.stringify(document, null, 2) + "\n";
  const signatureBase64 = sign(null, Buffer.from(bytes, "utf8"), input.privateKey).toString(
    "base64"
  );
  return { document, bytes, signatureBase64 };
}

export function createSignedConnectorRevocationDocument(input: {
  privateKey: KeyObject;
  keyId: string;
  channel: ConnectorCatalogChannel;
  revocations: readonly ConnectorRevocationEntry[];
  previousRevision: string | null;
  generatedAt: Date;
}): SignedRevocations {
  const body = {
    schema_version: 1 as const,
    protocol: "soma-connector-revocations" as const,
    channel: input.channel,
    generated_at: input.generatedAt.toISOString(),
    previous_revision: input.previousRevision,
    revocations: normaliseRevocations(input.revocations, input.generatedAt)
  };
  const revision = sha256(JSON.stringify(body, null, 2) + "\n");
  const document: ConnectorRevocationDocument = { ...body, revision };
  const bytes = JSON.stringify(document, null, 2) + "\n";
  const signatureBase64 = sign(null, Buffer.from(bytes, "utf8"), input.privateKey).toString(
    "base64"
  );
  return { document, bytes, signatureBase64 };
}

function serializedCatalogRevision(row: Record<string, unknown>): ConnectorCatalogRevision {
  return {
    id: String(row.id),
    revisionNo: Number(row.revision_no),
    channel: row.channel as ConnectorCatalogChannel,
    revision: String(row.revision),
    previousRevision: row.previous_revision === null ? null : String(row.previous_revision),
    document: JSON.parse(String(row.document)) as ConnectorCatalogDocument,
    signatureBase64: String(row.signature_base64),
    signingKeyId: String(row.signing_key_id),
    changeType: row.change_type as ConnectorCatalogRevision["changeType"],
    sourceRevision: row.source_revision === null ? null : String(row.source_revision),
    description: String(row.description),
    createdBy: row.created_by === null ? null : String(row.created_by),
    createdAt: new Date(String(row.created_at)).toISOString()
  };
}

function serializedRevocationRevision(row: Record<string, unknown>): ConnectorRevocationRevision {
  return {
    id: String(row.id),
    revisionNo: Number(row.revision_no),
    channel: row.channel as ConnectorCatalogChannel,
    revision: String(row.revision),
    previousRevision: row.previous_revision === null ? null : String(row.previous_revision),
    document: JSON.parse(String(row.document)) as ConnectorRevocationDocument,
    signatureBase64: String(row.signature_base64),
    signingKeyId: String(row.signing_key_id),
    changeType: row.change_type as ConnectorRevocationRevision["changeType"],
    sourceRevision: row.source_revision === null ? null : String(row.source_revision),
    description: String(row.description),
    createdBy: row.created_by === null ? null : String(row.created_by),
    createdAt: new Date(String(row.created_at)).toISOString()
  };
}

export class ConnectorCatalogService {
  private readonly privateKey: KeyObject;
  private readonly keyId: string;

  constructor(options: { privateKeyPem: string; keyId: string }) {
    this.privateKey = createPrivateKey(options.privateKeyPem);
    this.keyId = options.keyId.trim();
    if (!this.keyId) throw new Error("A Connector catalog signing key id is required.");
  }

  async latest(client: DatabaseClient, channel: ConnectorCatalogChannel): Promise<ConnectorCatalogRevision | null> {
    const result = await client.query(
      `SELECT * FROM connector_catalog_revisions
       WHERE channel = $1 ORDER BY revision_no DESC LIMIT 1`,
      [channel]
    );
    return result.rows[0] ? serializedCatalogRevision(result.rows[0]) : null;
  }

  async list(
    client: DatabaseClient,
    options: { channel?: ConnectorCatalogChannel; limit?: number } = {}
  ): Promise<ConnectorCatalogRevision[]> {
    const limit = options.limit ?? 50;
    const result = options.channel
      ? await client.query(
          `SELECT * FROM connector_catalog_revisions
           WHERE channel = $1 ORDER BY revision_no DESC LIMIT $2`,
          [options.channel, limit]
        )
      : await client.query(
          `SELECT * FROM connector_catalog_revisions ORDER BY revision_no DESC LIMIT $1`,
          [limit]
        );
    return result.rows.map(serializedCatalogRevision);
  }

  async byId(client: DatabaseClient, id: string): Promise<ConnectorCatalogRevision | null> {
    const result = await client.query(
      `SELECT * FROM connector_catalog_revisions WHERE id = $1`,
      [id]
    );
    return result.rows[0] ? serializedCatalogRevision(result.rows[0]) : null;
  }

  async publish(
    client: DatabaseClient,
    input: {
      channel: ConnectorCatalogChannel;
      connectors: readonly ConnectorCatalogEntry[];
      description?: string;
      adminId: string;
    }
  ): Promise<ConnectorCatalogRevision> {
    await this.lock(client, input.channel);
    const latest = await this.latest(client, input.channel);
    const signed = createSignedConnectorCatalogDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      channel: input.channel,
      connectors: input.connectors,
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    });
    return this.insertCatalog(client, {
      signed,
      changeType: "publish",
      sourceRevision: null,
      description: input.description ?? "",
      adminId: input.adminId
    });
  }

  async promote(
    client: DatabaseClient,
    input: { revisionId: string; channel: ConnectorCatalogChannel; description?: string; adminId: string }
  ): Promise<ConnectorCatalogRevision> {
    const source = await this.byId(client, input.revisionId);
    if (!source) {
      throw new AppError(404, "connector_catalog_revision_not_found", "Connector catalog revision not found.");
    }
    if (source.channel !== "canary" || input.channel !== "stable") {
      throw new AppError(
        400,
        "connector_catalog_promotion_invalid",
        "Only a canary Connector catalog can be promoted to stable."
      );
    }
    await this.lock(client, input.channel);
    const latest = await this.latest(client, input.channel);
    const signed = createSignedConnectorCatalogDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      channel: input.channel,
      connectors: source.document.connectors,
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    });
    return this.insertCatalog(client, {
      signed,
      changeType: "promote",
      sourceRevision: source.id,
      description: input.description ?? `Promote revision ${source.revisionNo} to stable`,
      adminId: input.adminId
    });
  }

  async rollback(
    client: DatabaseClient,
    input: { revisionId: string; description?: string; adminId: string }
  ): Promise<ConnectorCatalogRevision> {
    const source = await this.byId(client, input.revisionId);
    if (!source) {
      throw new AppError(404, "connector_catalog_revision_not_found", "Connector catalog revision not found.");
    }
    await this.lock(client, source.channel);
    const latest = await this.latest(client, source.channel);
    if (latest?.id === source.id) {
      throw new AppError(
        409,
        "connector_catalog_already_current",
        "The selected Connector catalog revision is already current."
      );
    }
    const signed = createSignedConnectorCatalogDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      channel: source.channel,
      connectors: source.document.connectors,
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    });
    return this.insertCatalog(client, {
      signed,
      changeType: "rollback",
      sourceRevision: source.id,
      description: input.description ?? `Rollback to revision ${source.revisionNo}`,
      adminId: input.adminId
    });
  }

  async latestRevocations(
    client: DatabaseClient,
    channel: ConnectorCatalogChannel
  ): Promise<ConnectorRevocationRevision | null> {
    const result = await client.query(
      `SELECT * FROM connector_revocation_revisions
       WHERE channel = $1 ORDER BY revision_no DESC LIMIT 1`,
      [channel]
    );
    return result.rows[0] ? serializedRevocationRevision(result.rows[0]) : null;
  }

  async listRevocations(
    client: DatabaseClient,
    options: { channel?: ConnectorCatalogChannel; limit?: number } = {}
  ): Promise<ConnectorRevocationRevision[]> {
    const limit = options.limit ?? 50;
    const result = options.channel
      ? await client.query(
          `SELECT * FROM connector_revocation_revisions
           WHERE channel = $1 ORDER BY revision_no DESC LIMIT $2`,
          [options.channel, limit]
        )
      : await client.query(
          `SELECT * FROM connector_revocation_revisions ORDER BY revision_no DESC LIMIT $1`,
          [limit]
        );
    return result.rows.map(serializedRevocationRevision);
  }

  async revocationById(
    client: DatabaseClient,
    id: string
  ): Promise<ConnectorRevocationRevision | null> {
    const result = await client.query(
      `SELECT * FROM connector_revocation_revisions WHERE id = $1`,
      [id]
    );
    return result.rows[0] ? serializedRevocationRevision(result.rows[0]) : null;
  }

  async publishRevocations(
    client: DatabaseClient,
    input: {
      channel: ConnectorCatalogChannel;
      revocations: readonly ConnectorRevocationEntry[];
      description?: string;
      adminId: string;
    }
  ): Promise<ConnectorRevocationRevision> {
    await this.lockRevocations(client, input.channel);
    const latest = await this.latestRevocations(client, input.channel);
    const signed = createSignedConnectorRevocationDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      channel: input.channel,
      revocations: input.revocations,
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    });
    return this.insertRevocations(client, {
      signed,
      changeType: "publish",
      sourceRevision: null,
      description: input.description ?? "",
      adminId: input.adminId
    });
  }

  async promoteRevocations(
    client: DatabaseClient,
    input: { revisionId: string; channel: ConnectorCatalogChannel; description?: string; adminId: string }
  ): Promise<ConnectorRevocationRevision> {
    const source = await this.revocationById(client, input.revisionId);
    if (!source) {
      throw new AppError(404, "connector_revocation_revision_not_found", "Connector revocation revision not found.");
    }
    if (source.channel !== "canary" || input.channel !== "stable") {
      throw new AppError(
        400,
        "connector_revocation_promotion_invalid",
        "Only a canary Connector revocation set can be promoted to stable."
      );
    }
    await this.lockRevocations(client, input.channel);
    const latest = await this.latestRevocations(client, input.channel);
    const signed = createSignedConnectorRevocationDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      channel: input.channel,
      revocations: revocationEntriesFromDocument(source.document),
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    });
    return this.insertRevocations(client, {
      signed,
      changeType: "promote",
      sourceRevision: source.id,
      description: input.description ?? `Promote revision ${source.revisionNo} to stable`,
      adminId: input.adminId
    });
  }

  async rollbackRevocations(
    client: DatabaseClient,
    input: { revisionId: string; description?: string; adminId: string }
  ): Promise<ConnectorRevocationRevision> {
    const source = await this.revocationById(client, input.revisionId);
    if (!source) {
      throw new AppError(404, "connector_revocation_revision_not_found", "Connector revocation revision not found.");
    }
    await this.lockRevocations(client, source.channel);
    const latest = await this.latestRevocations(client, source.channel);
    if (latest?.id === source.id) {
      throw new AppError(
        409,
        "connector_revocation_already_current",
        "The selected Connector revocation revision is already current."
      );
    }
    const signed = createSignedConnectorRevocationDocument({
      privateKey: this.privateKey,
      keyId: this.keyId,
      channel: source.channel,
      revocations: revocationEntriesFromDocument(source.document),
      previousRevision: latest?.revision ?? null,
      generatedAt: new Date()
    });
    return this.insertRevocations(client, {
      signed,
      changeType: "rollback",
      sourceRevision: source.id,
      description: input.description ?? `Rollback to revision ${source.revisionNo}`,
      adminId: input.adminId
    });
  }

  signatureFor(revision: ConnectorCatalogRevision | ConnectorRevocationRevision): string {
    return signatureEnvelope(this.privateKey, revision.signingKeyId, revision.signatureBase64);
  }

  private async lock(client: DatabaseClient, channel: ConnectorCatalogChannel): Promise<void> {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('soma_connector_catalog_' || $1))", [
      channel
    ]);
  }

  private async lockRevocations(client: DatabaseClient, channel: ConnectorCatalogChannel): Promise<void> {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('soma_connector_revocations_' || $1))",
      [channel]
    );
  }

  private async insertCatalog(
    client: DatabaseClient,
    input: {
      signed: SignedCatalog;
      changeType: ConnectorCatalogRevision["changeType"];
      sourceRevision: string | null;
      description: string;
      adminId: string;
    }
  ): Promise<ConnectorCatalogRevision> {
    const result = await client.query(
      `INSERT INTO connector_catalog_revisions (
         channel, revision, previous_revision, document, signature_base64, signing_key_id,
         change_type, source_revision, description, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        input.signed.document.channel,
        input.signed.document.revision,
        input.signed.document.previous_revision,
        input.signed.bytes,
        input.signed.signatureBase64,
        this.keyId,
        input.changeType,
        input.sourceRevision,
        input.description.slice(0, 1000),
        input.adminId
      ]
    );
    return serializedCatalogRevision(result.rows[0]);
  }

  private async insertRevocations(
    client: DatabaseClient,
    input: {
      signed: SignedRevocations;
      changeType: ConnectorRevocationRevision["changeType"];
      sourceRevision: string | null;
      description: string;
      adminId: string;
    }
  ): Promise<ConnectorRevocationRevision> {
    const result = await client.query(
      `INSERT INTO connector_revocation_revisions (
         channel, revision, previous_revision, document, signature_base64, signing_key_id,
         change_type, source_revision, description, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        input.signed.document.channel,
        input.signed.document.revision,
        input.signed.document.previous_revision,
        input.signed.bytes,
        input.signed.signatureBase64,
        this.keyId,
        input.changeType,
        input.sourceRevision,
        input.description.slice(0, 1000),
        input.adminId
      ]
    );
    return serializedRevocationRevision(result.rows[0]);
  }
}

export const createSomaConnectorCatalogService = (
  config: AppConfig
): ConnectorCatalogService | null =>
  config.connectorCatalogSigning
    ? new ConnectorCatalogService(config.connectorCatalogSigning)
    : null;

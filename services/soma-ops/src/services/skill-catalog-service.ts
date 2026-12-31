import {
  createHash,
  createPrivateKey,
  createPublicKey,
  verify,
  type KeyObject
} from "node:crypto";
import type { AppConfig } from "../config.js";
import type { DatabaseClient } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";

export const skillCatalogChannels = ["stable", "canary"] as const;
export type SkillCatalogChannel = (typeof skillCatalogChannels)[number];

export type SkillCatalogDocument = Readonly<{
  schema_version: 1;
  protocol: "openscience-skill-marketplace";
  revision: string;
  marketplace: Readonly<{ id: "openscience-skills"; name: string }>;
  skills: Array<Readonly<Record<string, unknown>>>;
  release_index: Readonly<{ path: string; sha256: string }>;
  previous_revision: string | null;
}>;

export type SkillCatalogRevision = Readonly<{
  id: string;
  revisionNo: number;
  channel: SkillCatalogChannel;
  revision: string;
  previousRevision: string | null;
  document: string;
  signature: string;
  signingKeyId: string;
  changeType: "publish" | "promote" | "rollback";
  sourceRevision: string | null;
  description: string;
  createdBy: string | null;
  createdAt: string;
}>;

type SignatureEnvelope = Readonly<{
  schema_version: 1;
  algorithm: "ed25519";
  key_id: string;
  public_key: string;
  signature: string;
}>;

const sha256 = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");
const hashPattern = /^[a-f0-9]{64}$/u;

function serializedRevision(row: Record<string, unknown>): SkillCatalogRevision {
  return {
    id: String(row.id),
    revisionNo: Number(row.revision_no),
    channel: row.channel as SkillCatalogChannel,
    revision: String(row.revision),
    previousRevision: row.previous_revision === null ? null : String(row.previous_revision),
    document: String(row.document),
    signature: String(row.signature),
    signingKeyId: String(row.signing_key_id),
    changeType: row.change_type as SkillCatalogRevision["changeType"],
    sourceRevision: row.source_revision === null ? null : String(row.source_revision),
    description: String(row.description),
    createdBy: row.created_by === null ? null : String(row.created_by),
    createdAt: new Date(String(row.created_at)).toISOString()
  };
}

class SkillCatalogService {
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;
  private readonly publicKeyBase64: string;
  private readonly keyId: string;

  constructor(options: { privateKeyPem: string; keyId: string }) {
    this.privateKey = createPrivateKey(options.privateKeyPem);
    this.publicKey = createPublicKey(this.privateKey);
    this.publicKeyBase64 = this.publicKey
      .export({ format: "der", type: "spki" })
      .toString("base64");
    this.keyId = options.keyId.trim();
    if (!this.keyId) throw new Error("A Skill catalog signing key id is required.");
  }

  verifyCatalog(documentText: string, signatureText: string): SkillCatalogDocument {
    if (Buffer.byteLength(documentText, "utf8") > 4 * 1024 * 1024) {
      throw new AppError(400, "skill_catalog_too_large", "The Skill catalog exceeds 4 MiB.");
    }
    let envelope: SignatureEnvelope;
    try {
      envelope = JSON.parse(signatureText) as SignatureEnvelope;
    } catch {
      throw new AppError(400, "skill_catalog_signature_invalid", "The Skill catalog signature is invalid JSON.");
    }
    if (
      envelope.schema_version !== 1 ||
      envelope.algorithm !== "ed25519" ||
      envelope.key_id !== this.keyId ||
      envelope.public_key !== this.publicKeyBase64 ||
      typeof envelope.signature !== "string"
    ) {
      throw new AppError(
        400,
        "skill_catalog_signing_key_mismatch",
        "The Skill catalog was not signed by the configured Soma Marketplace key."
      );
    }
    if (
      !verify(
        null,
        Buffer.from(documentText, "utf8"),
        this.publicKey,
        Buffer.from(envelope.signature, "base64")
      )
    ) {
      throw new AppError(
        400,
        "skill_catalog_signature_invalid",
        "The Skill catalog signature does not match its bytes."
      );
    }
    let source: unknown;
    try {
      source = JSON.parse(documentText);
    } catch {
      throw new AppError(400, "skill_catalog_invalid", "The Skill catalog is invalid JSON.");
    }
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      throw new AppError(400, "skill_catalog_invalid", "The Skill catalog must be a JSON object.");
    }
    const document = source as Record<string, unknown>;
    if (
      document.schema_version !== 1 ||
      document.protocol !== "openscience-skill-marketplace" ||
      typeof document.revision !== "string" ||
      !hashPattern.test(document.revision) ||
      !document.marketplace ||
      typeof document.marketplace !== "object" ||
      !document.release_index ||
      typeof document.release_index !== "object" ||
      !Array.isArray(document.skills) ||
      document.skills.length > 2048
    ) {
      throw new AppError(
        400,
        "skill_catalog_invalid",
        "The Skill catalog does not match the supported Marketplace protocol."
      );
    }
    const marketplace = document.marketplace as Record<string, unknown>;
    const releaseIndex = document.release_index as Record<string, unknown>;
    if (
      marketplace.id !== "openscience-skills" ||
      typeof marketplace.name !== "string" ||
      typeof releaseIndex.path !== "string" ||
      typeof releaseIndex.sha256 !== "string" ||
      !hashPattern.test(releaseIndex.sha256) ||
      (document.previous_revision !== null &&
        (typeof document.previous_revision !== "string" ||
          !hashPattern.test(document.previous_revision)))
    ) {
      throw new AppError(
        400,
        "skill_catalog_invalid",
        "The Skill catalog identity or release index is invalid."
      );
    }
    const seen = new Set<string>();
    for (const skill of document.skills as Array<Record<string, unknown>>) {
      if (!skill || typeof skill !== "object" || typeof skill.id !== "string") {
        throw new AppError(400, "skill_catalog_invalid", "A Skill listing has no identity.");
      }
      if (seen.has(skill.id)) {
        throw new AppError(400, "skill_catalog_duplicate_skill", `Duplicate Skill listing: ${skill.id}`);
      }
      seen.add(skill.id);
    }
    const { revision, ...body } = document;
    if (sha256(JSON.stringify(body, null, 2) + "\n") !== revision) {
      throw new AppError(400, "skill_catalog_revision_mismatch", "The Skill catalog revision does not match its body.");
    }
    return document as unknown as SkillCatalogDocument;
  }

  async latest(
    client: DatabaseClient,
    channel: SkillCatalogChannel
  ): Promise<SkillCatalogRevision | null> {
    const result = await client.query(
      `SELECT * FROM skill_marketplace_catalog_revisions
       WHERE channel = $1 ORDER BY revision_no DESC LIMIT 1`,
      [channel]
    );
    return result.rows[0] ? serializedRevision(result.rows[0]) : null;
  }

  async list(
    client: DatabaseClient,
    options: { channel?: SkillCatalogChannel; limit?: number } = {}
  ): Promise<SkillCatalogRevision[]> {
    const limit = options.limit ?? 50;
    const result = options.channel
      ? await client.query(
          `SELECT * FROM skill_marketplace_catalog_revisions
           WHERE channel = $1 ORDER BY revision_no DESC LIMIT $2`,
          [options.channel, limit]
        )
      : await client.query(
          `SELECT * FROM skill_marketplace_catalog_revisions ORDER BY revision_no DESC LIMIT $1`,
          [limit]
        );
    return result.rows.map(serializedRevision);
  }

  async byId(client: DatabaseClient, id: string): Promise<SkillCatalogRevision | null> {
    const result = await client.query(
      `SELECT * FROM skill_marketplace_catalog_revisions WHERE id = $1`,
      [id]
    );
    return result.rows[0] ? serializedRevision(result.rows[0]) : null;
  }

  async publish(
    client: DatabaseClient,
    input: {
      channel: SkillCatalogChannel;
      document: string;
      signature: string;
      description?: string;
      adminId: string;
    }
  ): Promise<SkillCatalogRevision> {
    const document = this.verifyCatalog(input.document, input.signature);
    await this.lock(client, input.channel);
    const latest = await this.latest(client, input.channel);
    if (latest?.revision === document.revision) {
      throw new AppError(
        409,
        "skill_catalog_already_current",
        "That signed Skill catalog is already current on this channel."
      );
    }
    return this.insert(client, {
      channel: input.channel,
      document: document as unknown as Record<string, unknown>,
      documentText: input.document,
      signature: input.signature,
      previousRevision: latest?.revision ?? null,
      changeType: "publish",
      sourceRevision: null,
      description: input.description ?? "",
      adminId: input.adminId
    });
  }

  async promote(
    client: DatabaseClient,
    input: { revisionId: string; channel: SkillCatalogChannel; description?: string; adminId: string }
  ): Promise<SkillCatalogRevision> {
    const source = await this.byId(client, input.revisionId);
    if (!source) {
      throw new AppError(404, "skill_catalog_revision_not_found", "Skill catalog revision not found.");
    }
    if (source.channel !== "canary" || input.channel !== "stable") {
      throw new AppError(
        400,
        "skill_catalog_promotion_invalid",
        "Only a canary Skill catalog can be promoted to stable."
      );
    }
    await this.lock(client, input.channel);
    const latest = await this.latest(client, input.channel);
    return this.insert(client, {
      channel: input.channel,
      document: JSON.parse(source.document) as Record<string, unknown>,
      documentText: source.document,
      signature: source.signature,
      previousRevision: latest?.revision ?? null,
      changeType: "promote",
      sourceRevision: source.id,
      description: input.description ?? `Promote revision ${source.revisionNo} to stable`,
      adminId: input.adminId
    });
  }

  async rollback(
    client: DatabaseClient,
    input: { revisionId: string; description?: string; adminId: string }
  ): Promise<SkillCatalogRevision> {
    const source = await this.byId(client, input.revisionId);
    if (!source) {
      throw new AppError(404, "skill_catalog_revision_not_found", "Skill catalog revision not found.");
    }
    await this.lock(client, source.channel);
    const latest = await this.latest(client, source.channel);
    if (latest?.id === source.id) {
      throw new AppError(
        409,
        "skill_catalog_already_current",
        "The selected Skill catalog revision is already current."
      );
    }
    return this.insert(client, {
      channel: source.channel,
      document: JSON.parse(source.document) as Record<string, unknown>,
      documentText: source.document,
      signature: source.signature,
      previousRevision: latest?.revision ?? null,
      changeType: "rollback",
      sourceRevision: source.id,
      description: input.description ?? `Rollback to revision ${source.revisionNo}`,
      adminId: input.adminId
    });
  }

  private async lock(client: DatabaseClient, channel: SkillCatalogChannel): Promise<void> {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('soma_skill_catalog_' || $1))",
      [channel]
    );
  }

  private async insert(
    client: DatabaseClient,
    input: {
      channel: SkillCatalogChannel;
      document: Record<string, unknown>;
      documentText: string;
      signature: string;
      previousRevision: string | null;
      changeType: SkillCatalogRevision["changeType"];
      sourceRevision: string | null;
      description: string;
      adminId: string;
    }
  ): Promise<SkillCatalogRevision> {
    try {
      const result = await client.query(
        `INSERT INTO skill_marketplace_catalog_revisions (
           channel, revision, previous_revision, document, signature, signing_key_id,
           change_type, source_revision, description, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          input.channel,
          String(input.document.revision),
          input.previousRevision,
          input.documentText,
          input.signature,
          this.keyId,
          input.changeType,
          input.sourceRevision,
          input.description.slice(0, 1000),
          input.adminId
        ]
      );
      return serializedRevision(result.rows[0]);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        throw new AppError(
          409,
          "skill_catalog_revision_exists",
          "That signed Skill catalog is already published on this channel."
        );
      }
      throw error;
    }
  }

  signatureFor(revision: SkillCatalogRevision): string {
    return revision.signature;
  }
}

export const createSomaSkillCatalogService = (config: AppConfig): SkillCatalogService | null =>
  config.skillMarketplaceSigning
    ? new SkillCatalogService(config.skillMarketplaceSigning)
    : null;

export { SkillCatalogService };

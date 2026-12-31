import {
  createHash,
  generateKeyPairSync,
  randomUUID,
  verify
} from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createPool } from "../../src/db/pool.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { UnconfiguredPaymentProvider } from "../../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../../src/providers/sms.js";
import {
  bearer,
  createTestConfig,
  insertAdminSession,
  insertTestAdmin,
  resetDatabase
} from "../support/test-app.js";

const adminEmail = "connectors-admin@soma.test";
const adminPassword = "connectors-admin-password-123";
const keyId = "soma-connectors-catalog-test-1";
const toolHash = "a".repeat(64);
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const privateKeyPem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();

const connector = {
  id: "pubmed",
  version: `0.0.0+sha256.${toolHash}`,
  adapter: "builtin",
  tool_schema_hash: toolHash,
  authentication: { kind: "api-key", credential_ids: ["ncbi"] },
  default_permissions: { mode: "allow", tool_overrides: [] },
  compatibility: {
    host: "soma",
    min_version: "1.0.0",
    max_version: null,
    protocol_version: 1
  },
  health: "healthy",
  tool_ids: ["pubmed.search"]
} as const;

let pool: pg.Pool;
let app: FastifyInstance;
let adminToken: string;

const adminHeaders = (): Record<string, string> => ({
  ...bearer(adminToken),
  "idempotency-key": randomUUID()
});

function verifySignedDocument(
  body: string,
  signatureBody: string
): Record<string, unknown> {
  const signature = JSON.parse(signatureBody) as {
    algorithm: string;
    key_id: string;
    public_key: string;
    signature: string;
  };
  expect(signature.algorithm).toBe("ed25519");
  expect(signature.key_id).toBe(keyId);
  expect(signature.public_key).toBe(
    publicKey.export({ format: "der", type: "spki" }).toString("base64")
  );
  expect(
    verify(null, Buffer.from(body, "utf8"), publicKey, Buffer.from(signature.signature, "base64"))
  ).toBe(true);
  const document = JSON.parse(body) as Record<string, unknown> & { revision: string };
  const { revision, ...unsigned } = document;
  expect(createHash("sha256").update(JSON.stringify(unsigned, null, 2) + "\n").digest("hex")).toBe(
    revision
  );
  return document;
}

beforeAll(async () => {
  const config = createTestConfig({
    connectorCatalogSigning: { privateKeyPem, keyId }
  });
  pool = createPool(config);
  await resetDatabase(pool);
  await runMigrations(pool, resolve(process.cwd(), "migrations"));
  await runSeedFiles(pool, resolve(process.cwd(), "seeds"));
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  });
  const adminId = await insertTestAdmin(pool, {
    email: adminEmail,
    password: adminPassword,
    role: "super_admin"
  });
  adminToken = await insertAdminSession(pool, adminId);
});

afterAll(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
});

describe("Connector catalog control plane", () => {
  it("publishes canary, promotes to stable, serves signed feeds, rolls back, and audits history", async () => {
    expect(
      (await app.inject({ method: "GET", url: "/connector-catalog/v1/stable/catalog.json" })).statusCode
    ).toBe(404);

    const canary = await app.inject({
      method: "POST",
      url: "/v1/admin/connectors/catalog-revisions",
      headers: adminHeaders(),
      payload: {
        channel: "canary",
        connectors: [connector],
        description: "Canary catalog"
      }
    });
    expect(canary.statusCode, canary.body).toBe(201);
    const canaryRevision = canary.json().revision as {
      id: string;
      revision: string;
      channel: string;
      changeType: string;
    };
    expect(canaryRevision).toMatchObject({ channel: "canary", changeType: "publish" });

    const canaryFeed = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/canary/catalog.json"
    });
    const canarySignature = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/canary/catalog.json.sig"
    });
    expect(canaryFeed.statusCode, canaryFeed.body).toBe(200);
    expect(canarySignature.statusCode, canarySignature.body).toBe(200);
    expect(verifySignedDocument(canaryFeed.body, canarySignature.body)).toMatchObject({
      protocol: "soma-connector-catalog",
      channel: "canary",
      connectors: [connector]
    });
    const cached = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/canary/catalog.json",
      headers: { "if-none-match": canaryFeed.headers.etag as string }
    });
    expect(cached.statusCode).toBe(304);

    const promoted = await app.inject({
      method: "POST",
      url: `/v1/admin/connectors/catalog-revisions/${canaryRevision.id}/promote`,
      headers: adminHeaders(),
      payload: { channel: "stable", description: "Promote canary" }
    });
    expect(promoted.statusCode, promoted.body).toBe(201);
    const stableV1 = promoted.json().revision as {
      id: string;
      revision: string;
      channel: string;
      changeType: string;
      sourceRevision: string;
    };
    expect(stableV1).toMatchObject({
      channel: "stable",
      changeType: "promote",
      sourceRevision: canaryRevision.id
    });

    const stableV2 = await app.inject({
      method: "POST",
      url: "/v1/admin/connectors/catalog-revisions",
      headers: adminHeaders(),
      payload: {
        channel: "stable",
        connectors: [{ ...connector, health: "degraded" }],
        description: "Degraded stable catalog"
      }
    });
    expect(stableV2.statusCode, stableV2.body).toBe(201);

    const rolledBack = await app.inject({
      method: "POST",
      url: `/v1/admin/connectors/catalog-revisions/${stableV1.id}/rollback`,
      headers: adminHeaders(),
      payload: { description: "Rollback degraded catalog" }
    });
    expect(rolledBack.statusCode, rolledBack.body).toBe(201);
    expect(rolledBack.json().revision).toMatchObject({
      channel: "stable",
      changeType: "rollback",
      sourceRevision: stableV1.id,
      previousRevision: stableV2.json().revision.revision
    });

    const stableFeed = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/stable/catalog.json"
    });
    const stableSignature = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/stable/catalog.json.sig"
    });
    expect(verifySignedDocument(stableFeed.body, stableSignature.body)).toMatchObject({
      channel: "stable",
      connectors: [{ id: "pubmed", health: "healthy" }]
    });

    const catalogHistory = await app.inject({
      method: "GET",
      url: "/v1/admin/connectors/catalog-revisions?channel=stable&limit=10",
      headers: bearer(adminToken)
    });
    expect(catalogHistory.statusCode, catalogHistory.body).toBe(200);
    expect(
      catalogHistory.json().items.map((item: { changeType: string }) => item.changeType)
    ).toEqual(["rollback", "publish", "promote"]);

    expect(
      (
        await app.inject({
          method: "GET",
          url: "/connector-catalog/v1/stable/revocations.json"
        })
      ).statusCode
    ).toBe(404);

    const emptyStable = await app.inject({
      method: "POST",
      url: "/v1/admin/connectors/revocation-revisions",
      headers: adminHeaders(),
      payload: { channel: "stable", revocations: [], description: "No revocations" }
    });
    expect(emptyStable.statusCode, emptyStable.body).toBe(201);
    const emptyStableRevision = emptyStable.json().revision as { id: string; revision: string };

    const canaryRevocation = await app.inject({
      method: "POST",
      url: "/v1/admin/connectors/revocation-revisions",
      headers: adminHeaders(),
      payload: {
        channel: "canary",
        revocations: [
          {
            id: "pubmed",
            version: connector.version,
            reason: "security",
            revokedAt: "2026-10-23T12:00:00.000Z"
          }
        ],
        description: "Withdraw PubMed"
      }
    });
    expect(canaryRevocation.statusCode, canaryRevocation.body).toBe(201);
    const canaryRevocationRevision = canaryRevocation.json().revision as { id: string };

    const promotedRevocation = await app.inject({
      method: "POST",
      url: `/v1/admin/connectors/revocation-revisions/${canaryRevocationRevision.id}/promote`,
      headers: adminHeaders(),
      payload: { channel: "stable", description: "Promote revocation" }
    });
    expect(promotedRevocation.statusCode, promotedRevocation.body).toBe(201);
    const promotedRevocationRevision = promotedRevocation.json().revision as {
      id: string;
      revision: string;
    };

    const revocationsFeed = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/stable/revocations.json"
    });
    const revocationsSignature = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/stable/revocations.json.sig"
    });
    expect(verifySignedDocument(revocationsFeed.body, revocationsSignature.body)).toMatchObject({
      protocol: "soma-connector-revocations",
      channel: "stable",
      revocations: [
        {
          id: "pubmed",
          version: connector.version,
          reason: "security",
          revoked_at: "2026-10-23T12:00:00.000Z"
        }
      ]
    });

    const revokedRollback = await app.inject({
      method: "POST",
      url: `/v1/admin/connectors/revocation-revisions/${emptyStableRevision.id}/rollback`,
      headers: adminHeaders(),
      payload: { description: "False positive rollback" }
    });
    expect(revokedRollback.statusCode, revokedRollback.body).toBe(201);
    expect(revokedRollback.json().revision).toMatchObject({
      changeType: "rollback",
      sourceRevision: emptyStableRevision.id,
      previousRevision: promotedRevocationRevision.revision
    });

    const restoredFeed = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/stable/revocations.json"
    });
    const restoredSignature = await app.inject({
      method: "GET",
      url: "/connector-catalog/v1/stable/revocations.json.sig"
    });
    expect(verifySignedDocument(restoredFeed.body, restoredSignature.body)).toMatchObject({
      revocations: []
    });

    const audit = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_logs
       WHERE action IN (
         'connector_catalog.publish',
         'connector_catalog.promote',
         'connector_catalog.rollback',
         'connector_catalog.revocation_publish',
         'connector_catalog.revocation_promote',
         'connector_catalog.revocation_rollback'
       )`
    );
    expect(audit.rows[0]?.count).toBe("8");
  });
});

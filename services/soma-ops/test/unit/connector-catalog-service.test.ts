import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  verify,
  type KeyObject
} from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createSignedConnectorCatalogDocument,
  createSignedConnectorRevocationDocument,
  type ConnectorCatalogEntry
} from "../../src/services/connector-catalog-service.js";

const hash = "a".repeat(64);
const entry: ConnectorCatalogEntry = {
  id: "pubmed",
  version: `0.0.0+sha256.${hash}`,
  adapter: "builtin",
  tool_schema_hash: hash,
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
};

function verifyEnvelope(
  bytes: string,
  signatureBase64: string,
  keyId: string,
  publicKey: KeyObject
): void {
  expect(
    verify(
      null,
      Buffer.from(bytes, "utf8"),
      publicKey,
      Buffer.from(signatureBase64, "base64")
    )
  ).toBe(true);
  const document = JSON.parse(bytes) as Record<string, unknown> & { revision: string };
  const { revision, ...body } = document;
  expect(createHash("sha256").update(JSON.stringify(body, null, 2) + "\n").digest("hex")).toBe(
    revision
  );
  expect(keyId).toMatch(/^soma-connectors-test-/u);
}

describe("Connector catalog signing", () => {
  it("signs the exact catalog bytes with the configured Ed25519 identity", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const signed = createSignedConnectorCatalogDocument({
      privateKey,
      keyId: "soma-connectors-test-1",
      channel: "stable",
      previousRevision: null,
      generatedAt: new Date("2026-10-23T12:00:00.000Z"),
      connectors: [entry]
    });

    expect(signed.document).toMatchObject({
      schema_version: 1,
      protocol: "soma-connector-catalog",
      channel: "stable",
      connectors: [{ id: "pubmed", version: entry.version }]
    });
    verifyEnvelope(
      signed.bytes,
      signed.signatureBase64,
      "soma-connectors-test-1",
      publicKey
    );
    expect(
      createPublicKey(privateKey).export({ format: "der", type: "spki" }).toString("base64")
    ).toBe(publicKey.export({ format: "der", type: "spki" }).toString("base64"));
  });

  it("sorts duplicate-free catalog entries and tool identities deterministically", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const second: ConnectorCatalogEntry = {
      ...entry,
      id: "a-connector",
      version: `0.0.0+sha256.${"b".repeat(64)}`,
      tool_schema_hash: "b".repeat(64),
      tool_ids: ["z.tool", "a.tool"]
    };
    const signed = createSignedConnectorCatalogDocument({
      privateKey,
      keyId: "soma-connectors-test-1",
      channel: "canary",
      previousRevision: "c".repeat(64),
      generatedAt: new Date("2026-10-23T12:00:00.000Z"),
      connectors: [entry, second]
    });
    expect(signed.document.connectors.map((item) => item.id)).toEqual([
      "a-connector",
      "pubmed"
    ]);
    expect(signed.document.connectors[0]?.tool_ids).toEqual(["a.tool", "z.tool"]);
  });

  it("rejects a catalog whose version is not derived from its schema hash", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    expect(() =>
      createSignedConnectorCatalogDocument({
        privateKey,
        keyId: "soma-connectors-test-1",
        channel: "stable",
        previousRevision: null,
        generatedAt: new Date("2026-10-23T12:00:00.000Z"),
        connectors: [{ ...entry, version: "1.0.0" }]
      })
    ).toThrow("version derived from its tool schema hash");
  });

  it("rejects duplicate Connector ids and duplicate revocations", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    expect(() =>
      createSignedConnectorCatalogDocument({
        privateKey,
        keyId: "soma-connectors-test-1",
        channel: "stable",
        previousRevision: null,
        generatedAt: new Date("2026-10-23T12:00:00.000Z"),
        connectors: [entry, entry]
      })
    ).toThrow("same Connector cannot appear twice");
    expect(() =>
      createSignedConnectorRevocationDocument({
        privateKey,
        keyId: "soma-connectors-test-1",
        channel: "stable",
        previousRevision: null,
        generatedAt: new Date("2026-10-23T12:00:00.000Z"),
        revocations: [
          { id: "pubmed", version: null, reason: "security" },
          { id: "pubmed", version: null, reason: "withdrawn" }
        ]
      })
    ).toThrow("same Connector and version cannot appear twice");
  });

  it("preserves the original revoked_at timestamp when signing a revocation revision", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const signed = createSignedConnectorRevocationDocument({
      privateKey,
      keyId: "soma-connectors-test-1",
      channel: "stable",
      previousRevision: null,
      generatedAt: new Date("2026-10-23T12:00:00.000Z"),
      revocations: [
        {
          id: "pubmed",
          version: entry.version,
          reason: "security",
          revokedAt: "2026-10-20T08:00:00.000Z"
        }
      ]
    });
    expect(signed.document.revocations[0]?.revoked_at).toBe("2026-10-20T08:00:00.000Z");
  });
});

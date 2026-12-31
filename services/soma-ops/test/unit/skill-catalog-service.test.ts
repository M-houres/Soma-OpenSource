import {
  createHash,
  generateKeyPairSync,
  sign
} from "node:crypto";
import { describe, expect, it } from "vitest";
import { SkillCatalogService } from "../../src/services/skill-catalog-service.js";

const keyId = "soma-skills-catalog-test-1";
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const privateKeyPem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
const publicKeyBase64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");

function signedCatalog(input: {
  skills?: Array<{ id: string; version: string }>;
  previousRevision?: string | null;
} = {}): { document: string; signature: string; revision: string } {
  const body = {
    schema_version: 1,
    protocol: "openscience-skill-marketplace",
    marketplace: { id: "openscience-skills", name: "Soma Research Skills" },
    skills: input.skills ?? [{ id: "paper-reading", version: "1.0.0" }],
    release_index: {
      path: `indexes/${"a".repeat(64)}.json`,
      sha256: "a".repeat(64)
    },
    previous_revision: input.previousRevision ?? null
  };
  const revision = createHash("sha256")
    .update(JSON.stringify(body, null, 2) + "\n")
    .digest("hex");
  const document = JSON.stringify({ ...body, revision }, null, 2) + "\n";
  const signature = JSON.stringify({
    schema_version: 1,
    algorithm: "ed25519",
    key_id: keyId,
    public_key: publicKeyBase64,
    signature: sign(null, Buffer.from(document), privateKey).toString("base64")
  });
  return { document, signature, revision };
}

describe("Skill catalog admission", () => {
  it("verifies the exact signed bytes and Marketplace revision", () => {
    const service = new SkillCatalogService({ privateKeyPem, keyId });
    const catalog = signedCatalog();
    expect(service.verifyCatalog(catalog.document, catalog.signature)).toMatchObject({
      protocol: "openscience-skill-marketplace",
      revision: catalog.revision,
      skills: [{ id: "paper-reading" }]
    });
  });

  it("rejects a catalog signed by another identity", () => {
    const service = new SkillCatalogService({ privateKeyPem, keyId });
    const catalog = signedCatalog();
    const signature = JSON.parse(catalog.signature) as Record<string, unknown>;
    expect(() =>
      service.verifyCatalog(
        catalog.document,
        JSON.stringify({ ...signature, key_id: "another-key" })
      )
    ).toThrow("not signed by the configured Soma Marketplace key");
  });

  it("rejects body changes without a matching signature", () => {
    const service = new SkillCatalogService({ privateKeyPem, keyId });
    const catalog = signedCatalog();
    expect(() =>
      service.verifyCatalog(
        catalog.document.replace("Soma Research Skills", "Tampered Skills"),
        catalog.signature
      )
    ).toThrow("signature does not match its bytes");
  });

  it("rejects a revision that does not match the parsed body", () => {
    const service = new SkillCatalogService({ privateKeyPem, keyId });
    const body = {
      schema_version: 1,
      protocol: "openscience-skill-marketplace",
      marketplace: { id: "openscience-skills", name: "Soma Research Skills" },
      skills: [{ id: "paper-reading", version: "1.0.0" }],
      release_index: { path: `indexes/${"a".repeat(64)}.json`, sha256: "a".repeat(64) },
      previous_revision: null,
      revision: "b".repeat(64)
    };
    const document = JSON.stringify(body, null, 2) + "\n";
    const signature = JSON.stringify({
      schema_version: 1,
      algorithm: "ed25519",
      key_id: keyId,
      public_key: publicKeyBase64,
      signature: sign(null, Buffer.from(document), privateKey).toString("base64")
    });
    expect(() => service.verifyCatalog(document, signature)).toThrow(
      "revision does not match its body"
    );
  });

  it("rejects duplicate Skill listings", () => {
    const service = new SkillCatalogService({ privateKeyPem, keyId });
    const catalog = signedCatalog({
      skills: [
        { id: "paper-reading", version: "1.0.0" },
        { id: "paper-reading", version: "1.1.0" }
      ]
    });
    expect(() => service.verifyCatalog(catalog.document, catalog.signature)).toThrow(
      "Duplicate Skill listing"
    );
  });
});

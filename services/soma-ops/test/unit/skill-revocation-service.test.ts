import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  verify
} from "node:crypto";
import { describe, expect, it } from "vitest";
import { createSignedSkillRevocationDocument } from "../../src/services/skill-revocation-service.js";

describe("Skill revocation document signing", () => {
  it("sorts entries, hashes the exact body and signs the exact serialized bytes", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const signed = createSignedSkillRevocationDocument({
      privateKey,
      keyId: "soma-skills-test-1",
      previousRevision: null,
      generatedAt: new Date("2026-10-23T12:00:00.000Z"),
      revocations: [
        { id: "zeta-skill", version: null, reason: "withdrawn" },
        { id: "alpha-skill", version: "1.2.3", reason: "security" }
      ]
    });

    expect(signed.document.revocations.map((entry) => entry.id)).toEqual([
      "alpha-skill",
      "zeta-skill"
    ]);
    const { revision, ...body } = signed.document;
    expect(createHash("sha256").update(JSON.stringify(body, null, 2) + "\n").digest("hex")).toBe(
      revision
    );
    expect(verify(null, Buffer.from(signed.bytes), publicKey, Buffer.from(signed.signatureBase64, "base64"))).toBe(
      true
    );

    const signature = JSON.parse(signed.signatureBytes) as {
      key_id: string;
      public_key: string;
      signature: string;
    };
    expect(signature.key_id).toBe("soma-skills-test-1");
    expect(signature.public_key).toBe(
      createPublicKey(privateKey).export({ format: "der", type: "spki" }).toString("base64")
    );
    expect(
      verify(
        null,
        Buffer.from(signed.bytes),
        createPublicKey({ key: Buffer.from(signature.public_key, "base64"), format: "der", type: "spki" }),
        Buffer.from(signature.signature, "base64")
      )
    ).toBe(true);
  });

  it("rejects ambiguous duplicate revocations", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    expect(() =>
      createSignedSkillRevocationDocument({
        privateKey,
        keyId: "soma-skills-test-1",
        previousRevision: null,
        generatedAt: new Date("2026-10-23T12:00:00.000Z"),
        revocations: [
          { id: "same-skill", version: null, reason: "security" },
          { id: "same-skill", version: null, reason: "withdrawn" }
        ]
      })
    ).toThrow("cannot appear twice");
  });
});

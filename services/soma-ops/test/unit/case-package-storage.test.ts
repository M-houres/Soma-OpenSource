import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { signCasePackageArtifact } from "../../../../scripts/lib/soma-case-package-signing.mjs";
import { SomaCasePackageStorage } from "../../src/services/case-package-storage.js";

const roots: string[] = [];

const fixture = async () => {
  const root = await mkdtemp(join(tmpdir(), "soma-ops-case-package-"));
  roots.push(root);
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const privateKeyPem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const publicKeyBase64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const bytes = Buffer.from("PK\u0003\u0004real-case-package");
  const signed = signCasePackageArtifact({
    caseId: "verified-case-001",
    version: "1.0.0",
    zipBytes: bytes,
    publicBaseUrl: "https://soma.restin.top/v1/case-packages/",
    signingKeyId: "case-release-1",
    privateKeyPem
  });
  const storage = new SomaCasePackageStorage({
    root,
    publicBaseUrl: "https://soma.restin.top/v1/case-packages/",
    signingPublicKeyBase64: publicKeyBase64,
    signingKeyId: "case-release-1"
  });
  return {
    root,
    bytes,
    signed,
    artifact: signed.metadata.casePackageArtifact,
    publicKeyBase64,
    storage
  };
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("Soma operations case package storage", () => {
  it("verifies a signed package before storing it immutably", async () => {
    const value = await fixture();
    const stored = await value.storage.store({
      caseId: "verified-case-001",
      version: "1.0.0",
      bytes: value.bytes,
      signatureBase64: value.artifact.signatureBase64,
      signingKeyId: "case-release-1"
    });

    expect(stored).toEqual(value.artifact);
    expect(createHash("sha256").update(value.bytes).digest("hex")).toBe(stored.sha256);
    const filename = new URL(stored.url).pathname.split("/").at(-1)!;
    expect(await readFile(join(value.root, filename))).toEqual(value.bytes);
    await expect(value.storage.resolvePublicFile(filename)).resolves.toMatchObject({
      bytes: value.bytes.length
    });

    await expect(
      value.storage.store({
        caseId: "verified-case-001",
        version: "1.0.0",
        bytes: value.bytes,
        signatureBase64: value.artifact.signatureBase64,
        signingKeyId: "case-release-1"
      })
    ).resolves.toEqual(stored);
  });

  it("rejects tampered signatures and untrusted signing keys without writing a package", async () => {
    const value = await fixture();

    await expect(
      value.storage.store({
        caseId: "verified-case-001",
        version: "1.0.0",
        bytes: Buffer.from("PK\u0003\u0004tampered"),
        signatureBase64: value.artifact.signatureBase64,
        signingKeyId: "case-release-1"
      })
    ).rejects.toMatchObject({ code: "case_package_signature_invalid" });
    await expect(
      value.storage.store({
        caseId: "verified-case-001",
        version: "1.0.0",
        bytes: value.bytes,
        signatureBase64: value.artifact.signatureBase64,
        signingKeyId: "another-release-key"
      })
    ).rejects.toMatchObject({ code: "case_package_key_unknown" });
  });

  it("verifies historical packages with a previous trusted key but rejects new uploads from it", async () => {
    const value = await fixture();
    const stored = await value.storage.store({
      caseId: "verified-case-001",
      version: "1.0.0",
      bytes: value.bytes,
      signatureBase64: value.artifact.signatureBase64,
      signingKeyId: "case-release-1"
    });
    const rotated = generateKeyPairSync("ed25519");
    const rotatedStorage = new SomaCasePackageStorage({
      root: value.root,
      publicBaseUrl: "https://soma.restin.top/v1/case-packages/",
      signingPublicKeyBase64: rotated.publicKey
        .export({ format: "der", type: "spki" })
        .toString("base64"),
      signingKeyId: "case-release-2",
      previousSigningPublicKeyBase64: value.publicKeyBase64,
      previousSigningKeyId: "case-release-1"
    });

    await expect(
      rotatedStorage.verifyArtifact({
        caseId: "verified-case-001",
        version: "1.0.0",
        artifact: stored
      })
    ).resolves.toBeUndefined();
    await expect(
      rotatedStorage.store({
        caseId: "verified-case-001",
        version: "1.0.0",
        bytes: value.bytes,
        signatureBase64: value.artifact.signatureBase64,
        signingKeyId: "case-release-1"
      })
    ).rejects.toMatchObject({ code: "case_package_key_unknown" });
  });

  it("does not expose files by traversal and notices corrupted immutable cache files", async () => {
    const value = await fixture();
    const stored = await value.storage.store({
      caseId: "verified-case-001",
      version: "1.0.0",
      bytes: value.bytes,
      signatureBase64: value.artifact.signatureBase64,
      signingKeyId: "case-release-1"
    });
    await expect(value.storage.resolvePublicFile("../case.zip")).resolves.toBeNull();

    const filename = new URL(stored.url).pathname.split("/").at(-1)!;
    await writeFile(join(value.root, filename), Buffer.from("corrupted-cache"));
    await expect(
      value.storage.store({
        caseId: "verified-case-001",
        version: "1.0.0",
        bytes: value.bytes,
        signatureBase64: value.artifact.signatureBase64,
        signingKeyId: "case-release-1"
      })
    ).rejects.toMatchObject({ code: "case_package_cache_corrupt" });
  });
});

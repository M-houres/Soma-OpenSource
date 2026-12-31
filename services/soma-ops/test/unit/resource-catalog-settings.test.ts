import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  getResourceCatalogSettings,
  parseSystemSettingValue,
  resourceCatalogSettingsSchema
} from "../../src/db/settings.js";
import type { DatabaseClient } from "../../src/db/transaction.js";
import {
  assertResourceCatalogSignature,
  canonicalResourceCatalogJson
} from "../../src/lib/resource-catalog-signature.js";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const publicKeyBase64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const keyId = "test-resource-key";

const signedCatalog = (): Record<string, unknown> => {
  const payload = { version: "2026-11-20.1", databases: [] };
  return {
    ...payload,
    signature: {
      keyId,
      value: sign(null, Buffer.from(canonicalResourceCatalogJson(payload), "utf8"), privateKey)
        .toString("base64")
    }
  };
};

describe("resource catalog settings", () => {
  it("rejects an unsigned catalog before it can be stored", () => {
    expect(() => parseSystemSettingValue("resource_catalog", { version: "v1" })).toThrow(
      /signature/i
    );
  });

  it("accepts a catalog whose signature matches its contents", () => {
    expect(() =>
      assertResourceCatalogSignature(signedCatalog(), { publicKey: publicKeyBase64, keyId })
    ).not.toThrow();
  });

  it("rejects a catalog that changed after signing", () => {
    expect(() =>
      assertResourceCatalogSignature(
        { ...signedCatalog(), version: "v2" },
        { publicKey: publicKeyBase64, keyId }
      )
    ).toThrow(/signature/i);
  });

  it("rejects a malformed minimum host version that clients would silently discard", () => {
    let code: unknown;
    try {
      parseSystemSettingValue("resource_catalog", {
        version: "2026-11-20.1",
        minHostVersion: "1.6"
      });
    } catch (error) {
      code = (error as { code?: unknown }).code;
    }
    expect(code).toBe("invalid_setting");
  });

  it("accepts the Soma 2.0 presentation and access snapshots", () => {
    const parsed = resourceCatalogSettingsSchema.safeParse({
      version: "2026-11-24T00:32:20.071Z",
      schemaVersion: 2,
      minHostVersion: "2.0.0",
      skillGroups: [],
      skillPresentation: [
        {
          id: "nature-writing",
          name: "Nature Writing",
          description: "Draft and structure research manuscripts.",
          groupId: "writing",
          source: "cloud"
        }
      ],
      databaseDomains: [],
      databases: [],
      databaseAccess: [
        {
          databaseId: "SOMA-DB-0001",
          name: "NHANES",
          accessState: "direct",
          readiness: "READY_FILE",
          connectorId: "nhanes",
          officialHome: "https://www.cdc.gov/nchs/nhanes/",
          license: "Official terms",
          auth: "None",
          capabilities: ["list files", "download files"],
          lastVerifiedAt: "2026-11-24T00:00:00.000Z"
        }
      ],
      signature: { keyId, value: "A".repeat(88) }
    });
    expect(parsed.success).toBe(true);
  });

  it("stops serving a legacy unsigned row instead of breaking the public configuration", async () => {
    const db = {
      query: async () => ({ rows: [{ value: { version: "legacy-unsigned" } }] })
    } as unknown as DatabaseClient;
    await expect(getResourceCatalogSettings(db)).resolves.toBeNull();
  });
});

import { createPublicKey, verify } from "node:crypto";
import { AppError } from "./errors.js";

// Must match src/shared/soma-resource-catalog-signature.ts. The ops service only needs the public
// half; the private key remains on the release workstation.
export const RESOURCE_CATALOG_KEY_ID = "soma-resources-2026-11";
export const RESOURCE_CATALOG_PUBLIC_KEY =
  "MCowBQYDK2VwAyEAyhXms8nXYDh2u7ntmjA62DnLQMpyvW4gK5xcmmWTg4A=";

const canonicalValue = (value: unknown): unknown => {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalValue);
  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(source).sort()) {
    const entry = source[key];
    if (entry !== undefined) result[key] = canonicalValue(entry);
  }
  return result;
};

export const canonicalResourceCatalogJson = (value: unknown): string =>
  JSON.stringify(canonicalValue(value));

const pinnedPublicKey = createPublicKey({
  key: Buffer.from(RESOURCE_CATALOG_PUBLIC_KEY, "base64"),
  format: "der",
  type: "spki"
});

// Operators must sign the exact snapshot before it can be stored. This prevents an unsigned or
// mistyped catalog from reaching production and then being silently discarded by every client.
export const assertResourceCatalogSignature = (
  value: unknown,
  options: { publicKey?: string; keyId?: string } = {}
): void => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "invalid_resource_catalog", "Resource catalog must be an object.");
  }
  const catalog = value as Record<string, unknown>;
  const signature = catalog.signature;
  if (!signature || typeof signature !== "object" || Array.isArray(signature)) {
    throw new AppError(
      400,
      "resource_catalog_signature_required",
      "Resource catalog must include a signature."
    );
  }
  const { keyId, value: signatureValue } = signature as Record<string, unknown>;
  const expectedKeyId = options.keyId ?? RESOURCE_CATALOG_KEY_ID;
  if (keyId !== expectedKeyId || typeof signatureValue !== "string") {
    throw new AppError(
      400,
      "resource_catalog_signature_invalid",
      "Resource catalog signature key is not recognized."
    );
  }
  const payload: Record<string, unknown> = { ...catalog };
  delete payload.signature;
  let key = pinnedPublicKey;
  if (options.publicKey) {
    try {
      key = createPublicKey({
        key: Buffer.from(options.publicKey, "base64"),
        format: "der",
        type: "spki"
      });
    } catch {
      throw new AppError(
        400,
        "resource_catalog_signature_invalid",
        "Resource catalog public key is invalid."
      );
    }
  }
  let valid = false;
  try {
    valid = verify(
      null,
      Buffer.from(canonicalResourceCatalogJson(payload), "utf8"),
      key,
      Buffer.from(signatureValue, "base64")
    );
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new AppError(
      400,
      "resource_catalog_signature_invalid",
      "Resource catalog signature does not match its contents."
    );
  }
};

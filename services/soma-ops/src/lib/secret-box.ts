import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = "v1";
const AAD = Buffer.from("soma-admin-mfa-secret-v1", "utf8");
const IV_BYTES = 12;
const TAG_BYTES = 16;

function deriveKey(keyMaterial: string): Buffer {
  if (keyMaterial.length < 32) {
    throw new Error("Admin MFA encryption key must contain at least 32 characters.");
  }
  return createHash("sha256")
    .update("soma-admin-mfa-key-v1\0")
    .update(keyMaterial, "utf8")
    .digest();
}

export function sealSecret(plaintext: string, keyMaterial: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(keyMaterial), iv);
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url")
  ].join(".");
}

export function openSecret(sealed: string, keyMaterial: string): string {
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("Admin MFA secret has an unsupported envelope.");
  }
  const iv = Buffer.from(parts[1] ?? "", "base64url");
  const tag = Buffer.from(parts[2] ?? "", "base64url");
  const ciphertext = Buffer.from(parts[3] ?? "", "base64url");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("Admin MFA secret envelope is malformed.");
  }
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(keyMaterial), iv);
  decipher.setAAD(AAD);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Admin MFA secret authentication failed.");
  }
}

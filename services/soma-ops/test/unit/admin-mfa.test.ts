import { describe, expect, it } from "vitest";
import { openSecret, sealSecret } from "../../src/lib/secret-box.js";
import {
  buildTotpUri,
  decodeBase32,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode
} from "../../src/lib/totp.js";

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const KEY = "test-admin-mfa-encryption-key-with-32-characters";

describe("administrator MFA primitives", () => {
  it("implements the RFC 4226 base32 secret and six-digit truncation", () => {
    expect(decodeBase32(RFC_SECRET).toString("ascii")).toBe("12345678901234567890");
    expect(generateTotpCode(RFC_SECRET, 1)).toBe("287082");
  });

  it("accepts the current time window once and rejects replay", () => {
    const secret = generateTotpSecret();
    const nowMs = 1_700_000_000_000;
    const step = Math.floor(nowMs / 30_000);
    const code = generateTotpCode(secret, step);
    const first = verifyTotpCode({ secret, code, nowMs });
    expect(first).toMatchObject({ valid: true, step, reason: "valid" });
    expect(verifyTotpCode({ secret, code, nowMs, lastUsedStep: step })).toMatchObject({
      valid: false,
      reason: "replayed"
    });
  });

  it("rejects malformed codes and secrets", () => {
    expect(verifyTotpCode({ secret: RFC_SECRET, code: "12345" })).toMatchObject({
      valid: false,
      reason: "malformed_code"
    });
    expect(verifyTotpCode({ secret: "not-base32-!", code: "123456" })).toMatchObject({
      valid: false,
      reason: "malformed_secret"
    });
  });

  it("builds a standards-compatible otpauth URI", () => {
    const uri = buildTotpUri({ issuer: "Soma Ops", accountName: "admin@soma.test", secret: RFC_SECRET });
    expect(uri).toBe(
      `otpauth://totp/Soma%20Ops:admin%40soma.test?secret=${RFC_SECRET}&issuer=Soma+Ops&algorithm=SHA1&digits=6&period=30`
    );
  });

  it("encrypts MFA secrets with authentication and fails closed", () => {
    const sealed = sealSecret(RFC_SECRET, KEY);
    expect(sealed).not.toContain(RFC_SECRET);
    expect(openSecret(sealed, KEY)).toBe(RFC_SECRET);
    expect(() => openSecret(sealed, `${KEY}-different`)).toThrow("authentication failed");
    const parts = sealed.split(".");
    const ciphertext = Buffer.from(parts[3] ?? "", "base64url");
    if (ciphertext.length > 0) ciphertext[0] = (ciphertext[0] ?? 0) ^ 0x01;
    parts[3] = ciphertext.toString("base64url");
    expect(() => openSecret(parts.join("."), KEY)).toThrow("authentication failed");
  });
});

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;

export function encodeBase32(value: Buffer): string {
  let bits = 0;
  let buffer = 0;
  let output = "";
  for (const byte of value) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += BASE32_ALPHABET[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(buffer << (5 - bits)) & 31];
  return output;
}

export function decodeBase32(value: string): Buffer {
  const normalized = value.trim().replaceAll("=", "").replaceAll(/\s+/g, "").toUpperCase();
  if (!normalized) throw new Error("TOTP secret is empty.");
  let bits = 0;
  let buffer = 0;
  const output: number[] = [];
  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index < 0) throw new Error("TOTP secret is not valid base32.");
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >>> bits) & 0xff);
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret(bytes = 20): string {
  return encodeBase32(randomBytes(bytes));
}

export function totpStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / (STEP_SECONDS * 1000));
}

export function generateTotpCode(secret: string, step: number): string {
  if (!Number.isSafeInteger(step) || step < 0) throw new Error("TOTP step is invalid.");
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    ((digest[offset + 1] ?? 0) << 16) |
    ((digest[offset + 2] ?? 0) << 8) |
    (digest[offset + 3] ?? 0);
  return (binary % 1_000_000).toString().padStart(6, "0");
}

export interface TotpVerification {
  valid: boolean;
  step: number | null;
  reason: "valid" | "invalid" | "replayed" | "malformed_secret" | "malformed_code";
}

export function verifyTotpCode(input: {
  secret: string;
  code: string;
  nowMs?: number;
  window?: number;
  lastUsedStep?: number | null;
}): TotpVerification {
  if (!/^\d{6}$/.test(input.code)) {
    return { valid: false, step: null, reason: "malformed_code" };
  }
  const currentStep = totpStep(input.nowMs);
  const window = Math.max(0, Math.min(input.window ?? 1, 2));
  let matchedStep: number | null = null;
  try {
    for (let delta = -window; delta <= window; delta += 1) {
      const candidateStep = currentStep + delta;
      if (candidateStep < 0) continue;
      const candidate = Buffer.from(generateTotpCode(input.secret, candidateStep), "ascii");
      const supplied = Buffer.from(input.code, "ascii");
      if (candidate.length === supplied.length && timingSafeEqual(candidate, supplied)) {
        matchedStep = candidateStep;
        break;
      }
    }
  } catch {
    return { valid: false, step: null, reason: "malformed_secret" };
  }
  if (matchedStep === null) return { valid: false, step: null, reason: "invalid" };
  if (input.lastUsedStep !== null && input.lastUsedStep !== undefined && matchedStep <= input.lastUsedStep) {
    return { valid: false, step: matchedStep, reason: "replayed" };
  }
  return { valid: true, step: matchedStep, reason: "valid" };
}

export function buildTotpUri(input: { issuer: string; accountName: string; secret: string }): string {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.accountName)}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: "SHA1",
    digits: "6",
    period: String(STEP_SECONDS)
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

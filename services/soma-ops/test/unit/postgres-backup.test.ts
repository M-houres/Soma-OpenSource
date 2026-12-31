import { describe, expect, it } from "vitest";
import { decryptBackup, encryptBackup } from "../../scripts/postgres-backup.js";

const PASSPHRASE = "test-only-passphrase-with-32-characters";

describe("encrypted PostgreSQL backup archive", () => {
  it("round-trips a pg_dump payload without exposing it in clear text", () => {
    const payload = Buffer.from("PGDMP-test-custom-format-payload-\u0000\u0001", "binary");
    const encrypted = encryptBackup({
      payload,
      passphrase: PASSPHRASE,
      source: { container: "postgres-test", database: "soma_ops_test" }
    });

    expect(encrypted.archive.includes(payload)).toBe(false);
    expect(encrypted.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(encrypted.header.source).toEqual({
      container: "postgres-test",
      database: "soma_ops_test"
    });
    expect(decryptBackup({ archive: encrypted.archive, passphrase: PASSPHRASE }).equals(payload)).toBe(
      true
    );
  });

  it("fails closed with a wrong passphrase", () => {
    const encrypted = encryptBackup({
      payload: Buffer.from("sensitive backup bytes"),
      passphrase: PASSPHRASE,
      source: { container: "postgres-test", database: "soma_ops_test" }
    });

    expect(() =>
      decryptBackup({
        archive: encrypted.archive,
        passphrase: "a-different-passphrase-with-32-characters"
      })
    ).toThrow("Backup authentication failed");
  });

  it("detects ciphertext tampering", () => {
    const encrypted = encryptBackup({
      payload: Buffer.from("archive payload that must remain authenticated"),
      passphrase: PASSPHRASE,
      source: { container: "postgres-test", database: "soma_ops_test" }
    });
    const tampered = Buffer.from(encrypted.archive);
    const tamperIndex = tampered.length - 20;
    tampered.writeUInt8(tampered.readUInt8(tamperIndex) ^ 0x01, tamperIndex);

    expect(() => decryptBackup({ archive: tampered, passphrase: PASSPHRASE })).toThrow(
      "Backup authentication failed"
    );
  });

  it("rejects data without the Soma archive magic", () => {
    expect(() =>
      decryptBackup({ archive: Buffer.from("not-a-soma-backup"), passphrase: PASSPHRASE })
    ).toThrow("magic");
  });
});

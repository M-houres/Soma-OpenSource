import type { DatabaseClient } from "../db/transaction.js";

export const SOMA_TERMS_VERSION = "2026-11-17";
export const SOMA_PRIVACY_VERSION = "2026-11-17";

export interface TermsAcceptance {
  termsVersion: string;
  privacyVersion: string;
  acceptedAt: string;
}

export async function recordTermsAcceptance(
  db: DatabaseClient,
  input: {
    userId: string;
    termsVersion: string;
    privacyVersion: string;
    ip: string | null;
    userAgent: string | null;
    source?: string;
  }
): Promise<TermsAcceptance> {
  const result = await db.query<{
    terms_version: string;
    privacy_version: string;
    accepted_at: Date;
  }>(
    `INSERT INTO terms_acceptances
       (user_id, terms_version, privacy_version, ip, user_agent, source)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, terms_version, privacy_version)
     DO UPDATE SET accepted_at = terms_acceptances.accepted_at
     RETURNING terms_version, privacy_version, accepted_at`,
    [
      input.userId,
      input.termsVersion,
      input.privacyVersion,
      input.ip,
      input.userAgent,
      input.source ?? "desktop_sign_in"
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("Terms acceptance insert did not return a row.");
  return {
    termsVersion: row.terms_version,
    privacyVersion: row.privacy_version,
    acceptedAt: row.accepted_at.toISOString()
  };
}

export async function getLatestTermsAcceptance(
  db: DatabaseClient,
  userId: string
): Promise<TermsAcceptance | null> {
  const result = await db.query<{
    terms_version: string;
    privacy_version: string;
    accepted_at: Date;
  }>(
    `SELECT terms_version, privacy_version, accepted_at
     FROM terms_acceptances WHERE user_id = $1
     ORDER BY accepted_at DESC LIMIT 1`,
    [userId]
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    termsVersion: row.terms_version,
    privacyVersion: row.privacy_version,
    acceptedAt: row.accepted_at.toISOString()
  };
}

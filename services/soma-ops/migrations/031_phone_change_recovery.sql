-- Self-service phone change and lost-phone recovery.
--
-- Verification codes are purpose-scoped so a login code can never be replayed
-- against the phone-change or recovery endpoints. Recovery codes are stored as
-- peppered HMAC digests only; the plaintext value is shown once at generation.

ALTER TABLE phone_verifications DROP CONSTRAINT phone_verifications_purpose_check;
ALTER TABLE phone_verifications ADD CONSTRAINT phone_verifications_purpose_check
  CHECK (purpose IN ('login', 'old_phone', 'new_phone', 'recovery'));

CREATE INDEX phone_verifications_phone_purpose_active_idx
  ON phone_verifications (phone, purpose, expires_at DESC)
  WHERE status = 'sent' AND consumed_at IS NULL;

CREATE TABLE account_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX account_recovery_codes_hash_idx
  ON account_recovery_codes (code_hash);

CREATE UNIQUE INDEX account_recovery_codes_active_per_user_idx
  ON account_recovery_codes (user_id)
  WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE INDEX account_recovery_codes_user_created_idx
  ON account_recovery_codes (user_id, created_at DESC);

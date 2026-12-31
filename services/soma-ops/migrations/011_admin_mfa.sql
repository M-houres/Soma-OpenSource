ALTER TABLE admin_users
  ADD COLUMN mfa_secret_encrypted TEXT,
  ADD COLUMN mfa_enabled_at TIMESTAMPTZ,
  ADD COLUMN mfa_last_used_step BIGINT,
  ADD COLUMN mfa_pending_secret_encrypted TEXT,
  ADD COLUMN mfa_pending_created_at TIMESTAMPTZ;

CREATE TABLE admin_mfa_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX admin_mfa_challenges_active_idx
  ON admin_mfa_challenges (admin_user_id, expires_at DESC)
  WHERE consumed_at IS NULL;
CREATE INDEX admin_mfa_challenges_expiry_idx ON admin_mfa_challenges (expires_at);

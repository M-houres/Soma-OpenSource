-- Account deletion safety: re-authentication, a recoverable grace window,
-- and support lookup that does not retain the raw phone number.

ALTER TABLE users DROP CONSTRAINT users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check
  CHECK (status IN ('active', 'banned', 'deleted', 'deletion_pending'));

ALTER TABLE account_deletions ADD COLUMN phone_hash TEXT;
ALTER TABLE account_deletions ADD COLUMN order_ids UUID[] NOT NULL DEFAULT '{}';
CREATE INDEX account_deletions_phone_hash_idx ON account_deletions (phone_hash);

CREATE TABLE account_deletion_requests (
  id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  phone_hash TEXT NOT NULL,
  order_ids UUID[] NOT NULL DEFAULT '{}',
  forfeited_points BIGINT NOT NULL DEFAULT 0 CHECK (forfeited_points >= 0),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalize_at TIMESTAMPTZ NOT NULL,
  cancelled_at TIMESTAMPTZ,
  finalized_at TIMESTAMPTZ,
  deletion_id UUID REFERENCES account_deletions(id) ON DELETE SET NULL,
  requested_ip TEXT,
  requested_user_agent TEXT
);

CREATE INDEX account_deletion_requests_due_idx
  ON account_deletion_requests (finalize_at)
  WHERE cancelled_at IS NULL AND finalized_at IS NULL;
CREATE INDEX account_deletion_requests_phone_hash_idx
  ON account_deletion_requests (phone_hash);

ALTER TABLE account_deletions DROP CONSTRAINT account_deletions_actor_type_check;
ALTER TABLE account_deletions ADD CONSTRAINT account_deletions_actor_type_check
  CHECK (actor_type IN ('user', 'admin', 'system'));

-- Account lifecycle: exportable records, irreversible self-service deletion,
-- anonymized account identifiers, and an auditable forfeiture ledger entry.

ALTER TABLE users DROP CONSTRAINT users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check
  CHECK (status IN ('active', 'banned', 'deleted'));

ALTER TABLE users ADD COLUMN deleted_at TIMESTAMPTZ;

ALTER TABLE credit_ledger DROP CONSTRAINT credit_ledger_entry_type_check;
ALTER TABLE credit_ledger ADD CONSTRAINT credit_ledger_entry_type_check
  CHECK (entry_type IN (
    'trial_grant',
    'recharge',
    'usage_charge',
    'admin_adjustment',
    'invitee_reward',
    'inviter_reward',
    'campaign_reward',
    'refund_reversal',
    'expiration',
    'account_deletion_forfeiture'
  ));

CREATE TABLE account_deletions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'admin')),
  actor_id TEXT,
  reason TEXT,
  forfeited_points BIGINT NOT NULL DEFAULT 0 CHECK (forfeited_points >= 0),
  cancelled_orders INTEGER NOT NULL DEFAULT 0 CHECK (cancelled_orders >= 0),
  retained_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX account_deletions_deleted_at_idx ON account_deletions (deleted_at DESC);

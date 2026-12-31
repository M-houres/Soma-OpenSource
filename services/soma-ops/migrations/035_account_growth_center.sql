-- Account growth center: daily check-in, operator-issued redemption codes,
-- in-app announcements, and campaign categories used by the desktop client.
--
-- Every reward still flows through the append-only credit ledger. Amounts are
-- read from operational configuration or the redemption-code row at the moment
-- of the transaction; the desktop client never supplies a reward amount.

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
    'account_deletion_forfeiture',
    'daily_sign_reward',
    'redemption_code_reward'
  ));

INSERT INTO system_settings (key, value, description)
VALUES (
  'daily_sign',
  '{"enabled":true,"rewardPoints":100,"timezone":"Asia/Shanghai"}'::jsonb,
  'Daily check-in reward. Enabled by default; operators can change the amount, switch it off, or adjust the reset timezone.'
)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE daily_sign_ins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  sign_date DATE NOT NULL,
  timezone TEXT NOT NULL CHECK (length(timezone) BETWEEN 1 AND 64),
  reward_points BIGINT NOT NULL CHECK (reward_points > 0),
  ledger_id UUID UNIQUE REFERENCES credit_ledger(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, sign_date)
);

CREATE INDEX daily_sign_ins_user_created_idx
  ON daily_sign_ins (user_id, created_at DESC);

CREATE TABLE redemption_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 4 AND 64),
  name TEXT NOT NULL DEFAULT '' CHECK (length(name) <= 200),
  is_active BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  redeemed_count INTEGER NOT NULL DEFAULT 0 CHECK (redeemed_count >= 0),
  per_user_limit INTEGER NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  reward_points BIGINT NOT NULL CHECK (reward_points > 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (max_redemptions IS NULL OR redeemed_count <= max_redemptions)
);

CREATE INDEX redemption_codes_active_idx
  ON redemption_codes (is_active, starts_at, ends_at);

CREATE TABLE redemption_code_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  redemption_code_id UUID NOT NULL REFERENCES redemption_codes(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  redemption_sequence INTEGER NOT NULL CHECK (redemption_sequence > 0),
  points_granted BIGINT NOT NULL CHECK (points_granted > 0),
  ledger_id UUID UNIQUE REFERENCES credit_ledger(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (redemption_code_id, user_id, redemption_sequence),
  UNIQUE (redemption_code_id, user_id, idempotency_key)
);

CREATE INDEX redemption_code_redemptions_user_idx
  ON redemption_code_redemptions (user_id, created_at DESC);
CREATE INDEX redemption_code_redemptions_code_idx
  ON redemption_code_redemptions (redemption_code_id, created_at DESC);

CREATE TABLE announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 5000),
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warning', 'critical')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  dismissible BOOLEAN NOT NULL DEFAULT true,
  link_url TEXT,
  audience TEXT NOT NULL DEFAULT 'authenticated'
    CHECK (audience IN ('all', 'authenticated', 'new_users')),
  new_user_window_days INTEGER NOT NULL DEFAULT 7 CHECK (new_user_window_days > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX announcements_active_window_idx
  ON announcements (is_active, starts_at, ends_at);

CREATE TABLE announcement_dismissals (
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);

ALTER TABLE campaigns
  ADD COLUMN category TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN ('general', 'likes', 'share', 'free_model', 'invite'));

CREATE INDEX campaigns_category_window_idx
  ON campaigns (category, status, starts_at, ends_at);

CREATE TRIGGER redemption_codes_set_updated_at
  BEFORE UPDATE ON redemption_codes
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();

CREATE TRIGGER announcements_set_updated_at
  BEFORE UPDATE ON announcements
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned')),
  display_name TEXT,
  phone_verified_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  banned_at TIMESTAMPTZ,
  ban_reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX users_created_at_idx ON users (created_at DESC);
CREATE INDEX users_status_created_at_idx ON users (status, created_at DESC);
CREATE INDEX users_phone_search_idx ON users (phone text_pattern_ops);

CREATE TABLE phone_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'login' CHECK (purpose IN ('login')),
  code_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'consumed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  provider TEXT NOT NULL,
  provider_message_id TEXT,
  request_ip TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX phone_verifications_phone_created_idx
  ON phone_verifications (phone, created_at DESC);
CREATE INDEX phone_verifications_active_idx
  ON phone_verifications (phone, expires_at DESC)
  WHERE status = 'sent' AND consumed_at IS NULL;

CREATE TABLE auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  ip TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX auth_sessions_user_active_idx
  ON auth_sessions (user_id, expires_at DESC)
  WHERE revoked_at IS NULL;
CREATE INDEX auth_sessions_expires_idx ON auth_sessions (expires_at);

CREATE TABLE devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_key TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'unknown' CHECK (platform IN ('windows', 'macos', 'linux', 'unknown')),
  app_version TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_key)
);

CREATE TABLE credit_accounts (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  unit TEXT NOT NULL DEFAULT 'SOMA_POINTS' CHECK (unit = 'SOMA_POINTS'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'trial_grant',
    'recharge',
    'usage_charge',
    'admin_adjustment',
    'invitee_reward',
    'inviter_reward',
    'campaign_reward',
    'refund_reversal',
    'expiration'
  )),
  amount BIGINT NOT NULL CHECK (amount <> 0),
  balance_after BIGINT NOT NULL CHECK (balance_after >= 0),
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  description TEXT NOT NULL CHECK (length(description) > 0),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'admin', 'user', 'payment')),
  actor_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (reference_type, reference_id, entry_type)
);

CREATE INDEX credit_ledger_user_created_idx ON credit_ledger (user_id, created_at DESC, id DESC);
CREATE INDEX credit_ledger_created_idx ON credit_ledger (created_at DESC);

CREATE TABLE model_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  input_points_per_million BIGINT NOT NULL CHECK (input_points_per_million >= 0),
  cached_input_points_per_million BIGINT NOT NULL CHECK (cached_input_points_per_million >= 0),
  output_points_per_million BIGINT NOT NULL CHECK (output_points_per_million >= 0),
  cost_multiplier_bps INTEGER NOT NULL DEFAULT 10000 CHECK (cost_multiplier_bps >= 10000),
  is_active BOOLEAN NOT NULL DEFAULT true,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX model_prices_active_idx ON model_prices (is_active, model_key);

CREATE TABLE usage_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  model_price_id UUID NOT NULL REFERENCES model_prices(id) ON DELETE RESTRICT,
  model_key TEXT NOT NULL,
  input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  cached_input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (cached_input_tokens >= 0),
  output_tokens BIGINT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  charged_points BIGINT NOT NULL CHECK (charged_points >= 0),
  price_snapshot JSONB NOT NULL,
  idempotency_key TEXT NOT NULL,
  provider_request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX usage_records_user_created_idx ON usage_records (user_id, created_at DESC);
CREATE INDEX usage_records_created_idx ON usage_records (created_at DESC);

CREATE TABLE credit_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  price_cents BIGINT NOT NULL CHECK (price_cents > 0),
  currency CHAR(3) NOT NULL DEFAULT 'CNY' CHECK (currency = 'CNY'),
  points BIGINT NOT NULL CHECK (points > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX credit_packages_active_sort_idx ON credit_packages (is_active, sort_order, price_cents);

CREATE TABLE case_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  access_type TEXT NOT NULL CHECK (access_type IN ('free', 'paid')),
  price_cents BIGINT NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'CNY' CHECK (currency = 'CNY'),
  version TEXT NOT NULL DEFAULT '1.0.0',
  cover_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((access_type = 'free' AND price_cents = 0) OR (access_type = 'paid' AND price_cents > 0))
);

CREATE INDEX case_products_active_sort_idx ON case_products (is_active, sort_order, created_at DESC);

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('credit_package', 'case_product')),
  credit_package_id UUID REFERENCES credit_packages(id) ON DELETE RESTRICT,
  case_product_id UUID REFERENCES case_products(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN (
    'pending_payment',
    'payment_created',
    'paid',
    'cancelled',
    'expired',
    'payment_failed',
    'refund_review',
    'refunded'
  )),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  currency CHAR(3) NOT NULL DEFAULT 'CNY' CHECK (currency = 'CNY'),
  points_to_grant BIGINT NOT NULL DEFAULT 0 CHECK (points_to_grant >= 0),
  points_granted BIGINT NOT NULL DEFAULT 0 CHECK (points_granted >= 0),
  payment_provider TEXT NOT NULL,
  pay_payload JSONB,
  provider_transaction_id TEXT,
  idempotency_key TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key),
  CHECK (
    (kind = 'credit_package' AND credit_package_id IS NOT NULL AND case_product_id IS NULL)
    OR
    (kind = 'case_product' AND case_product_id IS NOT NULL AND credit_package_id IS NULL)
  )
);

CREATE INDEX orders_user_created_idx ON orders (user_id, created_at DESC);
CREATE INDEX orders_status_created_idx ON orders (status, created_at DESC);
CREATE INDEX orders_provider_transaction_idx ON orders (payment_provider, provider_transaction_id);

CREATE TABLE payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  order_id UUID REFERENCES orders(id) ON DELETE RESTRICT,
  out_trade_no TEXT,
  provider_transaction_id TEXT,
  amount_cents BIGINT,
  event_created_at TIMESTAMPTZ,
  signature_verified BOOLEAN NOT NULL,
  processing_status TEXT NOT NULL CHECK (processing_status IN (
    'accepted',
    'duplicate',
    'ignored',
    'unknown_order',
    'amount_mismatch',
    'review_required',
    'error'
  )),
  processing_note TEXT,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);

CREATE INDEX payment_events_order_idx ON payment_events (order_id, received_at DESC);
CREATE INDEX payment_events_received_idx ON payment_events (received_at DESC);

CREATE TABLE case_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  case_product_id UUID NOT NULL REFERENCES case_products(id) ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK (source IN ('free_claim', 'purchase', 'admin_grant', 'campaign_reward')),
  order_id UUID REFERENCES orders(id) ON DELETE RESTRICT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, case_product_id)
);

CREATE INDEX case_entitlements_active_idx
  ON case_entitlements (user_id, granted_at DESC)
  WHERE revoked_at IS NULL;
CREATE INDEX case_entitlements_product_idx ON case_entitlements (case_product_id, granted_at DESC);

CREATE TABLE invite_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  inviter_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  redeemed_count INTEGER NOT NULL DEFAULT 0 CHECK (redeemed_count >= 0),
  invitee_reward_points BIGINT NOT NULL DEFAULT 0 CHECK (invitee_reward_points >= 0),
  inviter_reward_points BIGINT NOT NULL DEFAULT 0 CHECK (inviter_reward_points >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (max_redemptions IS NULL OR redeemed_count <= max_redemptions)
);

CREATE INDEX invite_codes_active_idx ON invite_codes (is_active, starts_at, ends_at);

CREATE TABLE invite_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code_id UUID NOT NULL REFERENCES invite_codes(id) ON DELETE RESTRICT,
  invitee_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  inviter_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  invitee_reward_points BIGINT NOT NULL DEFAULT 0 CHECK (invitee_reward_points >= 0),
  inviter_reward_points BIGINT NOT NULL DEFAULT 0 CHECK (inviter_reward_points >= 0),
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX invite_redemptions_code_idx ON invite_redemptions (invite_code_id, created_at DESC);
CREATE INDEX invite_redemptions_inviter_idx ON invite_redemptions (inviter_user_id, created_at DESC);

CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'ended')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  reward_points BIGINT NOT NULL DEFAULT 0 CHECK (reward_points >= 0),
  reward_case_product_id UUID REFERENCES case_products(id) ON DELETE RESTRICT,
  per_user_limit INTEGER NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  total_budget_points BIGINT CHECK (total_budget_points IS NULL OR total_budget_points >= 0),
  claimed_points BIGINT NOT NULL DEFAULT 0 CHECK (claimed_points >= 0),
  claimed_count INTEGER NOT NULL DEFAULT 0 CHECK (claimed_count >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (reward_points > 0 OR reward_case_product_id IS NOT NULL),
  CHECK (total_budget_points IS NULL OR claimed_points <= total_budget_points)
);

CREATE INDEX campaigns_status_window_idx ON campaigns (status, starts_at, ends_at);

CREATE TABLE campaign_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  claim_sequence INTEGER NOT NULL CHECK (claim_sequence > 0),
  points_granted BIGINT NOT NULL DEFAULT 0 CHECK (points_granted >= 0),
  case_product_id UUID REFERENCES case_products(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, user_id, claim_sequence),
  UNIQUE (campaign_id, user_id, idempotency_key)
);

CREATE INDEX campaign_rewards_user_idx ON campaign_rewards (user_id, created_at DESC);

CREATE TABLE admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin', 'operator', 'read_only')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX admin_users_email_lower_uidx ON admin_users (lower(email));

CREATE TABLE admin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip TEXT,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX admin_sessions_admin_active_idx
  ON admin_sessions (admin_user_id, expires_at DESC)
  WHERE revoked_at IS NULL;
CREATE INDEX admin_sessions_expires_idx ON admin_sessions (expires_at);

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('admin', 'system', 'user')),
  actor_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  before JSONB,
  after JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip TEXT,
  user_agent TEXT,
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC, id DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_type, actor_id, created_at DESC);
CREATE INDEX audit_logs_resource_idx ON audit_logs (resource_type, resource_id, created_at DESC);

CREATE TABLE system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'admin', 'internal')),
  actor_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed')),
  response_status INTEGER,
  response_body JSONB,
  resource_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (scope, actor_type, actor_id, idempotency_key)
);

CREATE INDEX idempotency_keys_created_idx ON idempotency_keys (created_at);

CREATE OR REPLACE FUNCTION soma_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION soma_reject_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER credit_accounts_set_updated_at BEFORE UPDATE ON credit_accounts
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER model_prices_set_updated_at BEFORE UPDATE ON model_prices
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER credit_packages_set_updated_at BEFORE UPDATE ON credit_packages
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER case_products_set_updated_at BEFORE UPDATE ON case_products
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER orders_set_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER case_entitlements_set_updated_at BEFORE UPDATE ON case_entitlements
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER invite_codes_set_updated_at BEFORE UPDATE ON invite_codes
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER campaigns_set_updated_at BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER admin_users_set_updated_at BEFORE UPDATE ON admin_users
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();
CREATE TRIGGER system_settings_set_updated_at BEFORE UPDATE ON system_settings
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();

CREATE TRIGGER credit_ledger_append_only
  BEFORE UPDATE OR DELETE ON credit_ledger
  FOR EACH ROW EXECUTE FUNCTION soma_reject_mutation();
CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION soma_reject_mutation();
CREATE TRIGGER payment_events_append_only
  BEFORE UPDATE OR DELETE ON payment_events
  FOR EACH ROW EXECUTE FUNCTION soma_reject_mutation();

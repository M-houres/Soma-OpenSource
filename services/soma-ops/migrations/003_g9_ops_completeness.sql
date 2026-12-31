-- G9 operational completeness: configurable growth policy, explicit case
-- listing lifecycle, consumable campaign eligibility, and trial ledger.

ALTER TABLE case_products
  ADD COLUMN listing_status TEXT NOT NULL DEFAULT 'published'
    CHECK (listing_status IN ('draft', 'published', 'suspended', 'archived')),
  ADD COLUMN published_at TIMESTAMPTZ,
  ADD COLUMN archived_at TIMESTAMPTZ;

UPDATE case_products
SET listing_status = CASE WHEN is_active THEN 'published' ELSE 'draft' END,
    published_at = CASE WHEN is_active THEN COALESCE(published_at, created_at) ELSE published_at END;

CREATE INDEX case_products_listing_idx
  ON case_products (listing_status, is_active, sort_order, created_at DESC);

ALTER TABLE invite_codes
  ADD COLUMN new_user_only BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN min_account_age_days INTEGER NOT NULL DEFAULT 0
    CHECK (min_account_age_days >= 0),
  ADD COLUMN max_redemptions_per_inviter INTEGER
    CHECK (max_redemptions_per_inviter IS NULL OR max_redemptions_per_inviter > 0),
  ADD COLUMN stackable_with_campaigns BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE campaigns
  ADD COLUMN priority INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN max_total_claims INTEGER
    CHECK (max_total_claims IS NULL OR max_total_claims > 0),
  ADD COLUMN stackable_with_invites BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE campaign_rewards
  ADD COLUMN order_id UUID REFERENCES orders(id) ON DELETE RESTRICT;

CREATE TABLE trial_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  points_granted BIGINT NOT NULL CHECK (points_granted > 0),
  points_remaining BIGINT NOT NULL CHECK (points_remaining >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  eligible_model_keys TEXT[] NOT NULL DEFAULT '{}'::text[],
  expired_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (points_remaining <= points_granted)
);

CREATE INDEX trial_grants_expiry_idx ON trial_grants (expires_at)
  WHERE points_remaining > 0 AND expired_at IS NULL;

ALTER TABLE usage_records
  ADD COLUMN trial_points_charged BIGINT NOT NULL DEFAULT 0
    CHECK (trial_points_charged >= 0 AND trial_points_charged <= charged_points);

CREATE INDEX campaign_rewards_order_idx ON campaign_rewards (order_id)
  WHERE order_id IS NOT NULL;

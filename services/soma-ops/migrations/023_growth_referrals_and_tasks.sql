-- Growth loop: trackable invite links, review-gated social tasks, evidence,
-- risk signals, and auditable reward reversal. Rewards continue to use the
-- append-only credit ledger; this migration adds no parallel points system.

ALTER TABLE invite_codes
  ADD COLUMN channel TEXT NOT NULL DEFAULT 'link'
    CHECK (length(channel) BETWEEN 1 AND 64);

CREATE TABLE invite_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code_id UUID NOT NULL REFERENCES invite_codes(id) ON DELETE RESTRICT,
  visitor_key_hash TEXT NOT NULL,
  ip_hash TEXT,
  user_agent_hash TEXT,
  referrer TEXT,
  channel TEXT NOT NULL DEFAULT 'link' CHECK (length(channel) BETWEEN 1 AND 64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (invite_code_id, visitor_key_hash)
);

CREATE INDEX invite_visits_code_created_idx
  ON invite_visits (invite_code_id, created_at DESC);
CREATE INDEX invite_visits_created_idx ON invite_visits (created_at DESC);

ALTER TABLE campaigns
  ADD COLUMN participation_mode TEXT NOT NULL DEFAULT 'instant'
    CHECK (participation_mode IN ('instant', 'manual_review')),
  ADD COLUMN evidence_required BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN task_instructions TEXT NOT NULL DEFAULT '',
  ADD COLUMN max_submissions_per_user INTEGER NOT NULL DEFAULT 3
    CHECK (max_submissions_per_user > 0);

CREATE TABLE campaign_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submission_sequence INTEGER NOT NULL CHECK (submission_sequence > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  evidence_text TEXT NOT NULL DEFAULT '',
  proof_url TEXT,
  proof_url_hash TEXT,
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  risk_reasons JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(risk_reasons) = 'array'),
  ip_hash TEXT,
  device_key_hash TEXT,
  review_note TEXT,
  reviewed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, user_id, submission_sequence)
);

CREATE INDEX campaign_submissions_status_idx
  ON campaign_submissions (status, created_at ASC);
CREATE UNIQUE INDEX campaign_submissions_one_pending_per_user_idx
  ON campaign_submissions (campaign_id, user_id)
  WHERE status = 'pending';
CREATE INDEX campaign_submissions_user_idx
  ON campaign_submissions (user_id, created_at DESC);
CREATE INDEX campaign_submissions_campaign_idx
  ON campaign_submissions (campaign_id, created_at DESC);
CREATE INDEX campaign_submissions_proof_hash_idx
  ON campaign_submissions (proof_url_hash)
  WHERE proof_url_hash IS NOT NULL;
CREATE INDEX campaign_submissions_ip_hash_idx
  ON campaign_submissions (ip_hash, created_at DESC)
  WHERE ip_hash IS NOT NULL;

CREATE TABLE campaign_submission_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES campaign_submissions(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL
    CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 3145728),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (submission_id)
);

CREATE INDEX campaign_submission_assets_sha256_idx
  ON campaign_submission_assets (sha256);

ALTER TABLE campaign_rewards
  ADD COLUMN submission_id UUID UNIQUE
    REFERENCES campaign_submissions(id) ON DELETE RESTRICT,
  ADD COLUMN budget_points_granted BIGINT NOT NULL DEFAULT 0
    CHECK (budget_points_granted >= 0),
  ADD COLUMN revoked_at TIMESTAMPTZ,
  ADD COLUMN revoke_reason TEXT,
  ADD COLUMN reversed_points BIGINT NOT NULL DEFAULT 0
    CHECK (reversed_points >= 0 AND reversed_points <= points_granted);

UPDATE campaign_rewards AS reward
SET budget_points_granted = reward.points_granted +
  CASE WHEN reward.case_product_id IS NULL THEN 0 ELSE campaign.reward_case_budget_points END
FROM campaigns AS campaign
WHERE campaign.id = reward.campaign_id;

CREATE INDEX campaign_rewards_active_user_idx
  ON campaign_rewards (campaign_id, user_id, created_at DESC)
  WHERE revoked_at IS NULL;
CREATE INDEX campaign_rewards_submission_idx
  ON campaign_rewards (submission_id)
  WHERE submission_id IS NOT NULL;

CREATE TRIGGER campaign_submissions_set_updated_at
  BEFORE UPDATE ON campaign_submissions
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();


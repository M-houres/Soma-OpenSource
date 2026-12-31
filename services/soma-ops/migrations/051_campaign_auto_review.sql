-- Review automation is opt-in per campaign. Shadow mode records a decision without
-- changing the submission or granting points; enforce mode only applies deterministic
-- low-risk rules. Human review remains the fallback for uncertain evidence.
ALTER TABLE campaigns
  ADD COLUMN auto_review_mode TEXT NOT NULL DEFAULT 'off'
    CHECK (auto_review_mode IN ('off', 'shadow', 'enforce')),
  ADD COLUMN auto_approve_max_points BIGINT NOT NULL DEFAULT 5000
    CHECK (auto_approve_max_points >= 0 AND auto_approve_max_points <= 1000000000000);

ALTER TABLE campaign_submissions
  ADD COLUMN auto_review JSONB
    CHECK (auto_review IS NULL OR jsonb_typeof(auto_review) = 'object');

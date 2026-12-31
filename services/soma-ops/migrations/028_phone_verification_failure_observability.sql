-- Preserve a sanitized provider failure category for operations without storing
-- message bodies, access keys, verification codes, or raw vendor responses.

ALTER TABLE phone_verifications
  ADD COLUMN failure_code TEXT,
  ADD COLUMN failure_at TIMESTAMPTZ;

CREATE INDEX phone_verifications_failure_idx
  ON phone_verifications (failure_at DESC)
  WHERE status = 'failed';

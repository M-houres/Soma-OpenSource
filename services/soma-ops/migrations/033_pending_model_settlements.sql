-- A completed upstream call is a billable fact even when the local ledger
-- transaction fails. Keep the reservation (and its hold) in a retryable
-- pending state instead of releasing the credit after the model has answered.

ALTER TABLE usage_reservations
  DROP CONSTRAINT usage_reservations_status_check;

ALTER TABLE usage_reservations
  ADD CONSTRAINT usage_reservations_status_check
  CHECK (status IN ('reserved', 'in_flight', 'pending_settlement', 'settled', 'released'));

ALTER TABLE usage_reservations
  ADD COLUMN actual_input_tokens BIGINT CHECK (actual_input_tokens >= 0),
  ADD COLUMN actual_cached_input_tokens BIGINT CHECK (actual_cached_input_tokens >= 0),
  ADD COLUMN actual_output_tokens BIGINT CHECK (actual_output_tokens >= 0),
  ADD COLUMN provider_request_id TEXT,
  ADD COLUMN provider_cost_snapshot JSONB,
  ADD COLUMN settlement_error TEXT,
  ADD COLUMN settlement_attempts INTEGER NOT NULL DEFAULT 0 CHECK (settlement_attempts >= 0),
  ADD COLUMN settlement_next_attempt_at TIMESTAMPTZ;

CREATE INDEX usage_reservations_pending_settlement_idx
  ON usage_reservations (settlement_next_attempt_at, updated_at)
  WHERE status = 'pending_settlement';

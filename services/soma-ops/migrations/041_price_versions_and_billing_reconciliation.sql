-- Price history and daily billing reconciliation.
--
-- model_prices remains the current projection used by admission. Every admin
-- change also appends a complete model_price_versions row so operators can
-- explain any historical charge without mutating the projection in place.

CREATE TABLE model_price_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_price_id UUID NOT NULL REFERENCES model_prices(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  model_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  input_points_per_million BIGINT NOT NULL CHECK (input_points_per_million >= 0),
  cached_input_points_per_million BIGINT NOT NULL CHECK (cached_input_points_per_million >= 0),
  output_points_per_million BIGINT NOT NULL CHECK (output_points_per_million >= 0),
  provider_input_cost_micros_per_million BIGINT,
  provider_cached_input_cost_micros_per_million BIGINT,
  provider_output_cost_micros_per_million BIGINT,
  cost_multiplier_bps INTEGER NOT NULL CHECK (cost_multiplier_bps >= 10000),
  is_active BOOLEAN NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  change_reason TEXT NOT NULL CHECK (length(change_reason) > 0),
  changed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (model_price_id, revision),
  CHECK (
    (
      provider_input_cost_micros_per_million IS NULL
      AND provider_cached_input_cost_micros_per_million IS NULL
      AND provider_output_cost_micros_per_million IS NULL
    )
    OR (
      provider_input_cost_micros_per_million >= 0
      AND provider_cached_input_cost_micros_per_million >= 0
      AND provider_output_cost_micros_per_million >= 0
    )
  )
);

CREATE INDEX model_price_versions_price_revision_idx
  ON model_price_versions (model_price_id, revision DESC);
CREATE INDEX model_price_versions_key_created_idx
  ON model_price_versions (model_key, created_at DESC);

CREATE TRIGGER model_price_versions_append_only
  BEFORE UPDATE OR DELETE ON model_price_versions
  FOR EACH ROW EXECUTE FUNCTION soma_reject_mutation();
CREATE TRIGGER model_price_versions_no_truncate
  BEFORE TRUNCATE ON model_price_versions
  FOR EACH STATEMENT EXECUTE FUNCTION soma_reject_truncate();

INSERT INTO model_price_versions (
  model_price_id, revision, model_key, display_name, input_points_per_million,
  cached_input_points_per_million, output_points_per_million,
  provider_input_cost_micros_per_million, provider_cached_input_cost_micros_per_million,
  provider_output_cost_micros_per_million, cost_multiplier_bps, is_active,
  effective_at, metadata, change_reason, changed_by, created_at
)
SELECT id, 1, model_key, display_name, input_points_per_million,
       cached_input_points_per_million, output_points_per_million,
       provider_input_cost_micros_per_million, provider_cached_input_cost_micros_per_million,
       provider_output_cost_micros_per_million, cost_multiplier_bps, is_active,
       effective_at, metadata, 'initial_projection_backfill', NULL, created_at
FROM model_prices
ON CONFLICT (model_price_id, revision) DO NOTHING;

-- Trusted accounts skip pre-consume above the trust threshold, matching the
-- Codar/new-api path. Keep the admission estimate separately for project,
-- session and case budgets without treating it as spendable-credit hold.
ALTER TABLE usage_reservations
  ADD COLUMN estimated_points BIGINT NOT NULL DEFAULT 0 CHECK (estimated_points >= 0);

UPDATE usage_reservations
SET estimated_points = reserved_points
WHERE estimated_points = 0 AND reserved_points > 0;

CREATE TABLE billing_reconciliation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reconciliation_date DATE NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',
  trigger TEXT NOT NULL CHECK (trigger IN ('scheduled', 'manual', 'startup')),
  status TEXT NOT NULL CHECK (status IN ('healthy', 'warning', 'critical')),
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX billing_reconciliation_runs_date_idx
  ON billing_reconciliation_runs (reconciliation_date DESC, checked_at DESC);
CREATE INDEX billing_reconciliation_runs_status_idx
  ON billing_reconciliation_runs (status, checked_at DESC);

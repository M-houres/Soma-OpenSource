-- Model-gateway billing: pre-call credit reservations, settled usage
-- attribution, and an append-only supplier cost ledger.

CREATE TABLE usage_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  model_price_id UUID NOT NULL REFERENCES model_prices(id) ON DELETE RESTRICT,
  model_key TEXT NOT NULL,
  max_input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (max_input_tokens >= 0),
  max_cached_input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (max_cached_input_tokens >= 0),
  max_output_tokens BIGINT NOT NULL DEFAULT 0 CHECK (max_output_tokens >= 0),
  reserved_points BIGINT NOT NULL CHECK (reserved_points >= 0),
  price_snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'in_flight', 'settled', 'released')),
  project_id TEXT,
  session_id TEXT,
  case_id TEXT,
  call_id TEXT,
  framework_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  settled_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  release_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX usage_reservations_user_status_idx
  ON usage_reservations (user_id, status, created_at DESC);
CREATE INDEX usage_reservations_expiry_idx
  ON usage_reservations (expires_at)
  WHERE status IN ('reserved', 'in_flight');
CREATE INDEX usage_reservations_attribution_idx
  ON usage_reservations (project_id, session_id, case_id, call_id, framework_id);

CREATE TRIGGER usage_reservations_set_updated_at
  BEFORE UPDATE ON usage_reservations
  FOR EACH ROW EXECUTE FUNCTION soma_set_updated_at();

ALTER TABLE usage_records
  ADD COLUMN reservation_id UUID UNIQUE REFERENCES usage_reservations(id) ON DELETE RESTRICT,
  ADD COLUMN project_id TEXT,
  ADD COLUMN session_id TEXT,
  ADD COLUMN case_id TEXT,
  ADD COLUMN call_id TEXT,
  ADD COLUMN framework_id TEXT;

CREATE INDEX usage_records_attribution_idx
  ON usage_records (project_id, session_id, case_id, call_id, framework_id);

CREATE TABLE cost_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  provider_event_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'provider_usage',
    'payment_fee',
    'sms',
    'storage',
    'bandwidth',
    'support',
    'other'
  )),
  cost_micros BIGINT NOT NULL CHECK (cost_micros >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'CNY' CHECK (currency = 'CNY'),
  user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  usage_id UUID REFERENCES usage_records(id) ON DELETE RESTRICT,
  reservation_id UUID REFERENCES usage_reservations(id) ON DELETE RESTRICT,
  model_key TEXT,
  project_id TEXT,
  session_id TEXT,
  case_id TEXT,
  call_id TEXT,
  framework_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX cost_events_provider_event_unique_idx
  ON cost_events (provider, provider_event_id)
  WHERE provider_event_id IS NOT NULL;
CREATE INDEX cost_events_created_idx ON cost_events (created_at DESC);
CREATE INDEX cost_events_attribution_idx
  ON cost_events (project_id, session_id, case_id, call_id, framework_id);

CREATE TRIGGER cost_events_append_only
  BEFORE UPDATE OR DELETE ON cost_events
  FOR EACH ROW EXECUTE FUNCTION soma_reject_mutation();
CREATE TRIGGER cost_events_no_truncate
  BEFORE TRUNCATE ON cost_events
  FOR EACH STATEMENT EXECUTE FUNCTION soma_reject_truncate();

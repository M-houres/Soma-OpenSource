-- Refund reconciliation and payment-safety state.
--
-- A refund is a financial fact that must be idempotent and auditable. Keep
-- every provider or manual refund in its own row so partial refunds can be
-- applied repeatedly without double-reversing the same points. When a refund
-- cannot be fully covered by the available credit balance, the account keeps a
-- collection hold instead of silently hiding the shortfall in order metadata.

ALTER TABLE orders
  ADD COLUMN refunded_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (refunded_amount_cents >= 0),
  ADD COLUMN reversed_points BIGINT NOT NULL DEFAULT 0 CHECK (reversed_points >= 0),
  ADD COLUMN payment_closed_at TIMESTAMPTZ;

ALTER TABLE orders
  ADD CONSTRAINT orders_refunded_amount_within_total_check
  CHECK (refunded_amount_cents <= amount_cents);

ALTER TABLE payment_events
  ADD COLUMN refund_amount_cents BIGINT CHECK (refund_amount_cents > 0),
  ADD COLUMN provider_refund_id TEXT;

-- A successful provider transaction must identify at most one local order.
-- The initial create-payment value uses the merchant order number, so only
-- settled orders participate in this uniqueness rule.
CREATE UNIQUE INDEX orders_provider_settled_transaction_unique_idx
  ON orders (payment_provider, provider_transaction_id)
  WHERE provider_transaction_id IS NOT NULL
    AND status IN ('paid', 'refund_review', 'refunded');

CREATE TABLE order_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK (source IN ('provider', 'manual')),
  provider TEXT,
  provider_event_id TEXT,
  provider_refund_id TEXT,
  external_reference TEXT,
  refund_amount_cents BIGINT NOT NULL CHECK (refund_amount_cents > 0),
  requested_points BIGINT NOT NULL DEFAULT 0 CHECK (requested_points >= 0),
  reversed_points BIGINT NOT NULL DEFAULT 0 CHECK (reversed_points >= 0),
  outstanding_points BIGINT NOT NULL DEFAULT 0 CHECK (outstanding_points >= 0),
  entitlement_revoked BOOLEAN NOT NULL DEFAULT false,
  outcome TEXT NOT NULL CHECK (outcome IN ('applied', 'review_required', 'written_off')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX order_refunds_provider_event_unique_idx
  ON order_refunds (provider, provider_event_id)
  WHERE provider IS NOT NULL AND provider_event_id IS NOT NULL;

CREATE UNIQUE INDEX order_refunds_manual_reference_unique_idx
  ON order_refunds (order_id, source, external_reference)
  WHERE source = 'manual' AND external_reference IS NOT NULL;

CREATE UNIQUE INDEX order_refunds_provider_refund_unique_idx
  ON order_refunds (order_id, provider, provider_refund_id)
  WHERE provider IS NOT NULL AND provider_refund_id IS NOT NULL;

CREATE UNIQUE INDEX order_refunds_provider_reference_unique_idx
  ON order_refunds (order_id, provider, external_reference)
  WHERE source = 'provider' AND provider IS NOT NULL AND external_reference IS NOT NULL;

CREATE INDEX order_refunds_order_created_idx
  ON order_refunds (order_id, created_at DESC);

ALTER TABLE credit_accounts
  ADD COLUMN outstanding_points BIGINT NOT NULL DEFAULT 0 CHECK (outstanding_points >= 0),
  ADD COLUMN model_access_blocked_at TIMESTAMPTZ,
  ADD COLUMN model_access_block_reason TEXT;

CREATE INDEX credit_accounts_model_access_blocked_idx
  ON credit_accounts (model_access_blocked_at)
  WHERE model_access_blocked_at IS NOT NULL;

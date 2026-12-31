-- User-initiated refund requests. The actual money movement still happens at
-- the payment provider; this table is the auditable queue and user-visible state.
CREATE TABLE refund_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  reason TEXT NOT NULL,
  requested_amount_cents BIGINT NOT NULL CHECK (requested_amount_cents > 0),
  resolution_note TEXT,
  refund_id UUID REFERENCES order_refunds(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX refund_requests_open_order_idx
  ON refund_requests (order_id)
  WHERE status IN ('pending', 'approved');
CREATE INDEX refund_requests_user_idx ON refund_requests (user_id, created_at DESC);
CREATE INDEX refund_requests_status_idx ON refund_requests (status, created_at ASC);

-- User invoice requests and the operations ledger for issuing or rejecting them.
-- Actual invoicing remains an external finance action; this table records the
-- request, decision, invoice number, and the user-visible state.
CREATE TABLE invoice_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'issued', 'rejected', 'cancelled')),
  invoice_type TEXT NOT NULL CHECK (invoice_type IN ('personal', 'company')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  tax_id TEXT,
  email TEXT NOT NULL CHECK (char_length(email) BETWEEN 3 AND 320),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  note TEXT,
  invoice_number TEXT,
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX invoice_requests_open_order_idx
  ON invoice_requests (order_id)
  WHERE status IN ('pending', 'issued');
CREATE INDEX invoice_requests_user_idx ON invoice_requests (user_id, created_at DESC);
CREATE INDEX invoice_requests_status_idx ON invoice_requests (status, created_at ASC);

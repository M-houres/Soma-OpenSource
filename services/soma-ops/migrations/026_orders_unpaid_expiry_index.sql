CREATE INDEX orders_unpaid_expiry_idx
  ON orders (expires_at)
  WHERE status IN ('pending_payment', 'payment_created');


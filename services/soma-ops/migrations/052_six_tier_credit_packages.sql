-- Six-tier public credit catalog approved on 2026-12-01.
--
-- The lower tier lowers the first-payment barrier without beating the 29-yuan
-- package on unit value; the upper tier extends the ladder for heavy and team
-- use. Existing tiers and retired rows are left untouched.

INSERT INTO credit_packages (
  code,
  name,
  description,
  price_cents,
  points,
  is_active,
  sort_order,
  metadata
) VALUES
  (
    'SOMA_CREDITS_9000',
    '尝鲜包',
    '9,000 点，适合首次体验与轻量试用',
    990,
    9000,
    true,
    5,
    '{"catalogVersion":"2026-12-01-six-tier","source":"six-tier-credit-catalog","paidSalesEnabled":true}'::jsonb
  ),
  (
    'SOMA_CREDITS_1200000',
    '团队包',
    '1,200,000 点，适合高强度项目与团队协作',
    79900,
    1200000,
    true,
    50,
    '{"catalogVersion":"2026-12-01-six-tier","source":"six-tier-credit-catalog","paidSalesEnabled":true}'::jsonb
  )
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_cents = EXCLUDED.price_cents,
  points = EXCLUDED.points,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  metadata = credit_packages.metadata || EXCLUDED.metadata,
  updated_at = now();

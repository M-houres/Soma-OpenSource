-- Four-tier public credit catalog approved on 2026-12-07.
--
-- Keep historical package rows for existing orders and audit links, but expose
-- exactly four active paid tiers: Entry, Standard, Professional, and Flagship.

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
    'SOMA_CREDITS_29000',
    '体验包',
    '29,000 点，适合首次体验与轻量研究任务',
    2900,
    29000,
    true,
    10,
    '{"catalogVersion":"2026-12-07-four-tier","source":"four-tier-credit-catalog","paidSalesEnabled":true}'::jsonb
  ),
  (
    'SOMA_CREDITS_120000',
    '标准包',
    '120,000 点，适合日常科研与多项目使用',
    9900,
    120000,
    true,
    20,
    '{"catalogVersion":"2026-12-07-four-tier","source":"four-tier-credit-catalog","paidSalesEnabled":true}'::jsonb
  ),
  (
    'SOMA_CREDITS_260000',
    '专业包',
    '260,000 点，适合高频研究与长上下文任务',
    19900,
    260000,
    true,
    30,
    '{"catalogVersion":"2026-12-07-four-tier","source":"four-tier-credit-catalog","paidSalesEnabled":true}'::jsonb
  ),
  (
    'SOMA_CREDITS_560000',
    '旗舰包',
    '560,000 点，适合高强度项目与团队协作',
    39900,
    560000,
    true,
    40,
    '{"catalogVersion":"2026-12-07-four-tier","source":"four-tier-credit-catalog","paidSalesEnabled":true}'::jsonb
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

UPDATE credit_packages
SET
  is_active = false,
  metadata = metadata || '{"retiredAt":"2026-12-07","retiredReason":"four-tier-credit-catalog"}'::jsonb,
  updated_at = now()
WHERE code IN ('SOMA_CREDITS_9000', 'SOMA_CREDITS_1200000');

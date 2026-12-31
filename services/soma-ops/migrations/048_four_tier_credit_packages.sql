-- Four-tier public credit package ladder approved on 2026-11-21.
--
-- The 29,000-point package keeps its id and historical orders. The old
-- 99,000- and 399,000-point rows are retired rather than deleted so existing
-- orders and audit links remain valid. New codes describe the delivered
-- points exactly and can be applied repeatedly without creating duplicates.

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
    '{"catalogVersion":"2026-11-21-paid-r2","source":"paid-ga-activation","paidSalesEnabled":true}'::jsonb
  ),
  (
    'SOMA_CREDITS_120000',
    '标准包',
    '120,000 点，适合日常科研与多项目使用',
    9900,
    120000,
    true,
    20,
    '{"catalogVersion":"2026-11-21-paid-r2","source":"paid-ga-activation","paidSalesEnabled":true}'::jsonb
  ),
  (
    'SOMA_CREDITS_260000',
    '专业包',
    '260,000 点，适合高频研究与长上下文任务',
    19900,
    260000,
    true,
    30,
    '{"catalogVersion":"2026-11-21-paid-r2","source":"paid-ga-activation","paidSalesEnabled":true}'::jsonb
  ),
  (
    'SOMA_CREDITS_560000',
    '旗舰包',
    '560,000 点，适合高强度项目与团队协作',
    39900,
    560000,
    true,
    40,
    '{"catalogVersion":"2026-11-21-paid-r2","source":"paid-ga-activation","paidSalesEnabled":true}'::jsonb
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
  metadata = metadata || '{"retiredAt":"2026-11-21","retiredReason":"four-tier-credit-catalog"}'::jsonb,
  updated_at = now()
WHERE code IN ('SOMA_CREDITS_99000', 'SOMA_CREDITS_399000');

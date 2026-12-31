-- Keep the seeded share campaign budget durable across fresh environments.
-- Production already has 1,000,000 points set through the operations API; this
-- migration only fills a NULL budget and preserves any operator customization.

UPDATE campaigns
SET total_budget_points = 1000000,
    updated_at = now()
WHERE code = 'SHARE_REWARD_2026'
  AND total_budget_points IS NULL;

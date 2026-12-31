-- G9: campaign budgets must reserve the points-equivalent value of case rewards.
-- The snapshot is captured when a campaign changes; later catalog price changes do
-- not silently rewrite an already-published campaign budget.

ALTER TABLE campaigns
  ADD COLUMN reward_case_budget_points BIGINT NOT NULL DEFAULT 0
    CHECK (reward_case_budget_points >= 0),
  ADD COLUMN claimed_budget_points BIGINT NOT NULL DEFAULT 0
    CHECK (claimed_budget_points >= 0);

UPDATE campaigns c
SET reward_case_budget_points = CASE
  WHEN c.reward_case_product_id IS NULL THEN 0
  ELSE CEIL(
    p.price_cents * COALESCE((s.value ->> 'pointsPerYuan')::numeric, 0) / 100
  )::bigint
END
FROM case_products p
LEFT JOIN system_settings s ON s.key = 'commerce'
WHERE p.id = c.reward_case_product_id;

UPDATE campaigns c
SET claimed_budget_points =
  c.claimed_points + COALESCE(
    (
      SELECT count(*)::bigint * c.reward_case_budget_points
      FROM campaign_rewards r
      WHERE r.campaign_id = c.id AND r.case_product_id IS NOT NULL
    ),
    0
  );

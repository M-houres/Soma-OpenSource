-- A paid order may fund at most one campaign reward within a campaign.
-- The campaign row lock already serializes claims, and this index protects the
-- invariant if a future code path bypasses that lock or the service is refactored.

CREATE UNIQUE INDEX campaign_rewards_campaign_order_unique_idx
  ON campaign_rewards (campaign_id, order_id)
  WHERE order_id IS NOT NULL;

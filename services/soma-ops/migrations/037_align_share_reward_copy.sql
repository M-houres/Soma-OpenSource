-- Keep the seeded share campaign in the same customer-facing language as the
-- desktop client, website, and operations console.

UPDATE campaigns
SET name = '分享有礼',
    updated_at = now()
WHERE code = 'SHARE_REWARD_2026'
  AND name = '分享有奖';

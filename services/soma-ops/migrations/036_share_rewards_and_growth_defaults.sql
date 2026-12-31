-- Share-reward tiers and customer-facing growth defaults.
--
-- Reward amounts remain server-side campaign rules. The desktop sends only the
-- reviewed like count; it never supplies the points amount.

ALTER TABLE campaign_submissions
  ADD COLUMN IF NOT EXISTS likes_count INTEGER,
  ADD COLUMN IF NOT EXISTS selected_reward_points BIGINT,
  ADD COLUMN IF NOT EXISTS selected_tier_min_likes INTEGER;

DO $$
BEGIN
  ALTER TABLE campaign_submissions
    ADD CONSTRAINT campaign_submissions_likes_count_check
    CHECK (likes_count IS NULL OR likes_count >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE campaign_submissions
    ADD CONSTRAINT campaign_submissions_selected_reward_points_check
    CHECK (selected_reward_points IS NULL OR selected_reward_points >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE campaign_submissions
    ADD CONSTRAINT campaign_submissions_selected_tier_min_likes_check
    CHECK (selected_tier_min_likes IS NULL OR selected_tier_min_likes >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Preserve any operator customization. These updates only migrate the exact
-- baseline values shipped by earlier migrations.
UPDATE system_settings
SET value = jsonb_set(value, '{enabled}', 'true'::jsonb, true)
WHERE key = 'daily_sign'
  AND value ->> 'enabled' = 'false'
  AND value ->> 'rewardPoints' = '100'
  AND value ->> 'timezone' = 'Asia/Shanghai';

UPDATE system_settings
SET value = jsonb_set(value, '{inviterRewardPoints}', '1000'::jsonb, true)
WHERE key = 'invite'
  AND value ->> 'inviteeRewardPoints' = '2000'
  AND value ->> 'inviterRewardPoints' = '2000';

-- User-generated codes snapshot their reward at creation. Migrate only the
-- untouched baseline snapshot so existing users see the same default that new
-- codes receive; operator-customized codes and rehearsals remain unchanged.
UPDATE invite_codes
SET inviter_reward_points = 1000,
    updated_at = now()
WHERE metadata ->> 'origin' = 'user'
  AND invitee_reward_points = 2000
  AND inviter_reward_points = 2000;

-- Record the resulting baseline without overwriting a customized setting.
INSERT INTO system_setting_versions (
  setting_key, version_no, value, description, change_type, changed_by
)
SELECT
  settings.key,
  COALESCE(
    (SELECT max(version_no) FROM system_setting_versions WHERE setting_key = settings.key),
    0
  ) + 1,
  settings.value,
  settings.description,
  CASE WHEN EXISTS (
    SELECT 1 FROM system_setting_versions WHERE setting_key = settings.key
  ) THEN 'update' ELSE 'create' END,
  settings.updated_by
FROM system_settings AS settings
WHERE settings.key IN ('daily_sign', 'invite')
  AND NOT EXISTS (
    SELECT 1
    FROM system_setting_versions AS version
    WHERE version.setting_key = settings.key
      AND version.value = settings.value
  );

INSERT INTO campaigns (
  code, name, description, status, starts_at, ends_at, rules, reward_points,
  per_user_limit, priority, max_total_claims, stackable_with_invites,
  total_budget_points, metadata, participation_mode, evidence_required,
  task_instructions, max_submissions_per_user, category
) VALUES (
  'SHARE_REWARD_2026',
  '分享有奖',
  '用 Soma 完成真实的科研或学习任务，在抖音或小红书发布作品，审核通过后按点赞数领取点数奖励。',
  'active',
  now() - interval '1 minute',
  now() + interval '365 days',
  '{"rewardTiers":[{"minLikes":0,"points":5000},{"minLikes":10,"points":10000},{"minLikes":20,"points":20000}]}'::jsonb,
  5000,
  1,
  80,
  NULL,
  true,
  NULL,
  '{"template":"share-reward","evidencePolicy":"public-post-and-like-count","reviewRequired":true,"rewardPolicy":"one-reward-per-account"}'::jsonb,
  'manual_review',
  true,
  $task$
1. 用 Soma 完成一个真实的科研、学习或办公任务。
2. 在抖音或小红书发布图文或视频，内容必须包含真实的 Soma 产品界面，并带 Soma / 科研相关话题。
3. 作品保持公开可见，提交作品链接和能显示账号名、发布时间、点赞数的截图。
4. 运营审核时按点赞数选择档位：发帖即送 5,000 点，10+ 赞 10,000 点，20+ 赞 20,000 点；审核通过后到账。
5. 同一账号仅奖励一次；删除、隐藏、重复使用或无法打开的内容不通过审核。
$task$,
  3,
  'share'
)
ON CONFLICT (code) DO NOTHING;

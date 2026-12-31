-- Align the seeded share-reward campaign with the reviewed launch tiers.
--
-- Migration 036 inserted the original 0/10/20 like tiers for fresh databases.
-- Production was corrected through the operations API, but fresh environments
-- would otherwise keep the old baseline. Only the exact seeded values are
-- migrated; operator-customized campaigns remain untouched.

UPDATE campaigns
SET rules = jsonb_set(
      rules,
      '{rewardTiers}',
      '[{"minLikes":10,"points":5000},{"minLikes":30,"points":10000},{"minLikes":50,"points":15000}]'::jsonb,
      true
    ),
    reward_points = 15000,
    task_instructions = $task$
1. 用 Soma 完成一个真实的科研、学习或办公任务。
2. 在抖音或小红书发布图文或视频，内容必须包含真实的 Soma 产品界面，并带 Soma / 科研相关话题。
3. 作品保持公开可见，提交作品链接和能显示账号名、发布时间、点赞数的截图。
4. 运营审核时按点赞数选择档位：10+ 赞 5,000 点，30+ 赞 10,000 点，50+ 赞 15,000 点；审核通过后到账。
5. 同一账号仅奖励一次；删除、隐藏、重复使用或无法打开的内容不通过审核。
$task$,
    updated_at = now()
WHERE code = 'SHARE_REWARD_2026'
  AND rules -> 'rewardTiers' = '[{"minLikes":0,"points":5000},{"minLikes":10,"points":10000},{"minLikes":20,"points":20000}]'::jsonb
  AND reward_points = 5000;

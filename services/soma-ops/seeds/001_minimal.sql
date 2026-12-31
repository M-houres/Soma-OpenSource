INSERT INTO system_settings (key, value, description)
VALUES
  (
    'trial',
    '{"enabled": true, "durationDays": 3, "points": 2000, "eligibleModelKeys": ["deepseek-flash"]}'::jsonb,
    'New-user trial. All values are operational configuration, not application constants.'
  ),
  (
    'commerce',
    '{"pointsPerYuan": 1000, "currency": "CNY", "orderExpiryMinutes": 30, "paymentFeeBps": 60}'::jsonb,
    'Commercial units and validity policy. No product, order, user, or balance is seeded.'
  ),
  (
    'support',
    '{"email": null, "responseWindowHours": 24, "refundPolicy": "manual_review"}'::jsonb,
    'Support/refund escalation configuration.'
  ),
  (
    'announcement',
    '{"enabled": false, "level": "info", "title": "", "message": "", "startsAt": null, "endsAt": null, "dismissible": true, "linkUrl": null, "audience": "all", "newUserWindowDays": 7}'::jsonb,
    'Public announcement content. Disabled and empty by default.'
  ),
  (
    'customer_service',
    '{"email": null, "wechat": null, "qq": null, "phone": null, "workingHours": "工作日 09:00-18:00", "responseWindowHours": 24, "helpUrl": null}'::jsonb,
    'Public support channels. Credentials must never be stored here.'
  ),
  (
    'feature_flags',
    '{"caseStore": false, "skillMarketplace": true, "invitations": true, "campaigns": true, "notifications": true, "scheduledTasks": false, "goalMode": false, "remoteSkillUpdates": true, "computerUse": false, "trial": true}'::jsonb,
    'Server-side feature switches consumed by the public config endpoint.'
  ),
  (
    'site',
    '{"siteName": "Soma", "baseUrl": null, "downloadUrl": null, "docsUrl": null, "termsUrl": null, "privacyUrl": null, "refundUrl": null, "maintenanceMode": false, "maintenanceMessage": "", "allowedPlatforms": ["windows"]}'::jsonb,
    'Public site/launch configuration; product URLs are configured operationally.'
  ),
  (
    'invite',
    '{"enabled": true, "userGeneratedEnabled": true, "inviteeRewardPoints": 2000, "inviterRewardPoints": 1000, "maxRedemptions": 100, "expiresInDays": 180, "newUserOnly": true, "minAccountAgeDays": 0, "maxRedemptionsPerInviter": null, "stackableWithCampaigns": true}'::jsonb,
    'Invite policy. User-generated codes use these server-side defaults and never trust client-supplied rewards.'
  ),
  (
    'model_budget',
    '{"enabled": false, "projectPointsLimit": 0, "sessionPointsLimit": 0, "casePointsLimit": 0, "projectTokensLimit": 0, "sessionTokensLimit": 0, "caseTokensLimit": 0}'::jsonb,
    'Optional point and total-token budgets by project, session, and research case. Disabled by default; zero means uncapped.'
  ),
  (
    'daily_sign',
    '{"enabled": true, "rewardPoints": 100, "timezone": "Asia/Shanghai"}'::jsonb,
    'Daily check-in reward. Enabled by default; operators can change the amount, switch it off, or adjust the reset timezone.'
  ),
  (
    'paid_sales',
    '{"enabled": false, "operatorLegalName": null, "operatorRegisteredAddress": null, "refundPolicyUrl": null, "privacyRequestUrl": null, "disclosureReviewedAt": null, "disclosureReviewedBy": null}'::jsonb,
    'Explicit paid-sales readiness and legal disclosure attestation. Disabled until real operator, support, refund, and privacy details are reviewed.'
  )
ON CONFLICT (key) DO NOTHING;

-- Capture the real seeded values as version 1 before any operator edit. This
-- makes the first production change reversible instead of silently replacing
-- an unversioned baseline. Existing version history is never modified.
INSERT INTO system_setting_versions (
  setting_key, version_no, value, description, change_type, changed_by
)
SELECT s.key, 1, s.value, s.description, 'create', s.updated_by
FROM system_settings s
WHERE NOT EXISTS (
  SELECT 1 FROM system_setting_versions v WHERE v.setting_key = s.key
)
ON CONFLICT (setting_key, version_no) DO NOTHING;

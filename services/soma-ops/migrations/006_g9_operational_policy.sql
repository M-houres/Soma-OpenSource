-- G9: make new-user and invitation policy values operational settings.
-- This migration only adds settings/JSON defaults; it does not alter users or balances.

UPDATE system_settings
SET value = value || jsonb_build_object(
  'newUserWindowDays',
  COALESCE((value ->> 'newUserWindowDays')::integer, 7)
)
WHERE key = 'announcement';

INSERT INTO system_settings (key, value, description)
VALUES (
  'invite',
  '{"enabled": true, "userGeneratedEnabled": true, "inviteeRewardPoints": 2000, "inviterRewardPoints": 2000, "maxRedemptions": 100, "expiresInDays": 180, "newUserOnly": true, "minAccountAgeDays": 0, "maxRedemptionsPerInviter": null, "stackableWithCampaigns": true}'::jsonb,
  'Invite policy. User-generated codes use these server-side defaults and never trust client-supplied rewards.'
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO system_setting_versions (
  setting_key, version_no, value, description, change_type, changed_by
)
SELECT s.key, 1, s.value, s.description, 'create', s.updated_by
FROM system_settings s
WHERE s.key IN ('announcement', 'invite')
  AND NOT EXISTS (
    SELECT 1 FROM system_setting_versions v WHERE v.setting_key = s.key
  )
ON CONFLICT (setting_key, version_no) DO NOTHING;

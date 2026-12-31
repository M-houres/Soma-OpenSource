-- Extend attribution budgets with total-token limits. Point limits remain in
-- the same operational setting; zero still means uncapped for that resource.

UPDATE system_settings
SET value = value || jsonb_build_object(
      'projectTokensLimit', 0,
      'sessionTokensLimit', 0,
      'caseTokensLimit', 0
    ),
    description = 'Optional point and total-token budgets by project, session, and research case. Disabled by default; zero means uncapped.'
WHERE key = 'model_budget';

INSERT INTO system_setting_versions (
  setting_key, version_no, value, description, change_type, changed_by
)
SELECT s.key,
       COALESCE((SELECT max(v.version_no) FROM system_setting_versions v WHERE v.setting_key = s.key), 0) + 1,
       s.value,
       s.description,
       'update',
       s.updated_by
FROM system_settings s
WHERE s.key = 'model_budget';

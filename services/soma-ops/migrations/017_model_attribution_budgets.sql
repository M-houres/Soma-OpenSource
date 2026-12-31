-- Optional per-context point budgets for model reservations. Limits are
-- operational settings rather than application constants. A zero limit means
-- that the corresponding scope is not capped.

INSERT INTO system_settings (key, value, description)
VALUES (
  'model_budget',
  '{"enabled": false, "projectPointsLimit": 0, "sessionPointsLimit": 0, "casePointsLimit": 0}'::jsonb,
  'Optional point budgets by project, session, and research case. Disabled by default; zero means uncapped.'
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO system_setting_versions (
  setting_key, version_no, value, description, change_type, changed_by
)
SELECT s.key, 1, s.value, s.description, 'create', s.updated_by
FROM system_settings s
WHERE s.key = 'model_budget'
  AND NOT EXISTS (
    SELECT 1 FROM system_setting_versions v WHERE v.setting_key = s.key
  )
ON CONFLICT (setting_key, version_no) DO NOTHING;

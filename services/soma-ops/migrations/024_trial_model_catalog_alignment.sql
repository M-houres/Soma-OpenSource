-- The initial trial seed referenced a model key that is not present in the
-- production catalog. New accounts could receive points that no managed model
-- was allowed to consume. Align the legacy default with the active model and
-- record the change in the reversible settings history.

UPDATE system_settings
SET value = jsonb_set(
      value,
      '{eligibleModelKeys}',
      '["deepseek-flash"]'::jsonb,
      true
    )
WHERE key = 'trial'
  AND value -> 'eligibleModelKeys' = '["deepseek-chat"]'::jsonb;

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
WHERE s.key = 'trial'
  AND s.value -> 'eligibleModelKeys' = '["deepseek-flash"]'::jsonb
  AND NOT EXISTS (
    SELECT 1
    FROM system_setting_versions v
    WHERE v.setting_key = s.key
      AND v.value = s.value
  );

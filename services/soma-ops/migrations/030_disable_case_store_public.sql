-- Case store launch decision: keep code and data, but hide the public store until a
-- case passes the replay/snapshot/licence/visual bar. Existing deployments were seeded
-- with caseStore=true, so a seed-only change would leave production exposed.

UPDATE system_settings
SET value = jsonb_set(value, '{caseStore}', 'false'::jsonb, true)
WHERE key = 'feature_flags'
  AND value @> '{"caseStore": true}'::jsonb;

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
WHERE s.key = 'feature_flags'
  AND s.value @> '{"caseStore": false}'::jsonb
  AND NOT EXISTS (
    SELECT 1 FROM system_setting_versions v
    WHERE v.setting_key = s.key AND v.value = s.value
  );

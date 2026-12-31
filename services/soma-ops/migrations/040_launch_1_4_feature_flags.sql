-- Soma 1.4 is the first public release and ships without scheduled tasks or goal mode.
-- Both features also have a build-time hard gate in the desktop client; this row keeps the
-- server-side switch in the same state so a misconfigured client cannot re-enable them.

UPDATE system_settings
SET value = value || '{"scheduledTasks": false, "goalMode": false}'::jsonb,
    updated_at = now()
WHERE key = 'feature_flags';

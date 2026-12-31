-- Bind each newly created session to the device key supplied at login so that a
-- user can revoke a lost device without revoking unrelated sessions.

ALTER TABLE auth_sessions ADD COLUMN device_key TEXT;

CREATE INDEX auth_sessions_user_device_active_idx
  ON auth_sessions (user_id, device_key)
  WHERE revoked_at IS NULL AND device_key IS NOT NULL;

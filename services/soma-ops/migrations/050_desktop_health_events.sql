-- Anonymous Desktop health receipts. There is deliberately no user, account, IP, hostname, path,
-- error message or free-form payload column. installation_id is a random per-install UUID used only
-- to deduplicate one device's attempt receipts and to join an update attempt across restarts.
CREATE TABLE desktop_health_events (
  id BIGSERIAL PRIMARY KEY,
  installation_id UUID NOT NULL,
  attempt_id UUID NOT NULL,
  event_kind TEXT NOT NULL CHECK (
    event_kind IN (
      'startup-ready',
      'startup-failed',
      'update-install-started',
      'update-install-confirmed',
      'update-install-failed'
    )
  ),
  app_version TEXT NOT NULL CHECK (char_length(app_version) BETWEEN 1 AND 64),
  from_version TEXT CHECK (from_version IS NULL OR char_length(from_version) BETWEEN 1 AND 64),
  to_version TEXT CHECK (to_version IS NULL OR char_length(to_version) BETWEEN 1 AND 64),
  error_code TEXT CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 64),
  platform TEXT NOT NULL CHECK (platform IN ('win32', 'darwin', 'linux')),
  arch TEXT NOT NULL CHECK (arch IN ('x64', 'arm64', 'ia32')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX desktop_health_events_attempt_uidx
  ON desktop_health_events (installation_id, attempt_id, event_kind);

CREATE INDEX desktop_health_events_created_at_idx
  ON desktop_health_events (created_at DESC);

-- Operational retention is 90 days. Ops deletes expired rows in bounded batches so this anonymous
-- table cannot grow without limit.
CREATE INDEX desktop_health_events_expiry_idx
  ON desktop_health_events (created_at);

COMMENT ON TABLE desktop_health_events IS
  'Anonymous Desktop startup and update-install receipts, retained for 90 days.';

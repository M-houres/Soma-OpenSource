-- Keep an append-only snapshot of every system setting change. Settings are
-- operational controls, so a rollback must restore a real historical value
-- rather than silently applying an in-memory default.

CREATE TABLE system_setting_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL,
  version_no INTEGER NOT NULL CHECK (version_no > 0),
  value JSONB NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  change_type TEXT NOT NULL CHECK (change_type IN ('create', 'update', 'delete', 'rollback')),
  rollback_of UUID REFERENCES system_setting_versions(id) ON DELETE RESTRICT,
  changed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (setting_key, version_no)
);

CREATE INDEX system_setting_versions_key_created_idx
  ON system_setting_versions (setting_key, created_at DESC, version_no DESC);

CREATE TRIGGER system_setting_versions_append_only
  BEFORE UPDATE OR DELETE ON system_setting_versions
  FOR EACH ROW EXECUTE FUNCTION soma_reject_mutation();

CREATE TRIGGER system_setting_versions_no_truncate
  BEFORE TRUNCATE ON system_setting_versions
  FOR EACH STATEMENT EXECUTE FUNCTION soma_reject_truncate();

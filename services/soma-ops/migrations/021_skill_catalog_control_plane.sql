-- Immutable, pre-signed Skill Marketplace catalog revisions. The exact signed bytes are stored so
-- stable and canary feeds remain byte-compatible with the desktop verifier.
CREATE TABLE skill_marketplace_catalog_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_no BIGSERIAL UNIQUE NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('stable', 'canary')),
  revision TEXT NOT NULL CHECK (revision ~ '^[a-f0-9]{64}$'),
  previous_revision TEXT CHECK (previous_revision IS NULL OR previous_revision ~ '^[a-f0-9]{64}$'),
  document TEXT NOT NULL,
  signature TEXT NOT NULL,
  signing_key_id TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('publish', 'promote', 'rollback')),
  source_revision UUID REFERENCES skill_marketplace_catalog_revisions(id) ON DELETE RESTRICT,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES admin_users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX skill_marketplace_catalog_revisions_channel_recent
  ON skill_marketplace_catalog_revisions (channel, revision_no DESC);
CREATE INDEX skill_marketplace_catalog_revisions_channel_revision
  ON skill_marketplace_catalog_revisions (channel, revision);

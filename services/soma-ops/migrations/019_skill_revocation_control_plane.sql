-- Immutable, signed Skill revocation revisions consumed by Soma clients.
CREATE TABLE skill_marketplace_revocation_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_no BIGSERIAL UNIQUE NOT NULL,
  revision TEXT UNIQUE NOT NULL CHECK (revision ~ '^[a-f0-9]{64}$'),
  previous_revision TEXT CHECK (previous_revision IS NULL OR previous_revision ~ '^[a-f0-9]{64}$'),
  document TEXT NOT NULL,
  signature_base64 TEXT NOT NULL,
  signing_key_id TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('publish', 'rollback')),
  rollback_of UUID REFERENCES skill_marketplace_revocation_revisions(id) ON DELETE RESTRICT,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES admin_users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX skill_marketplace_revocation_revisions_recent
  ON skill_marketplace_revocation_revisions (revision_no DESC);

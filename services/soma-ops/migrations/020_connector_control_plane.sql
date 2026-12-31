-- Immutable, signed Connector catalog and revocation revisions consumed by Soma clients.
CREATE TABLE connector_catalog_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_no BIGSERIAL UNIQUE NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('stable', 'canary')),
  revision TEXT UNIQUE NOT NULL CHECK (revision ~ '^[a-f0-9]{64}$'),
  previous_revision TEXT CHECK (previous_revision IS NULL OR previous_revision ~ '^[a-f0-9]{64}$'),
  document TEXT NOT NULL,
  signature_base64 TEXT NOT NULL,
  signing_key_id TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('publish', 'promote', 'rollback')),
  source_revision UUID REFERENCES connector_catalog_revisions(id) ON DELETE RESTRICT,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES admin_users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX connector_catalog_revisions_channel_recent
  ON connector_catalog_revisions (channel, revision_no DESC);

CREATE TABLE connector_revocation_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_no BIGSERIAL UNIQUE NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('stable', 'canary')),
  revision TEXT UNIQUE NOT NULL CHECK (revision ~ '^[a-f0-9]{64}$'),
  previous_revision TEXT CHECK (previous_revision IS NULL OR previous_revision ~ '^[a-f0-9]{64}$'),
  document TEXT NOT NULL,
  signature_base64 TEXT NOT NULL,
  signing_key_id TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('publish', 'promote', 'rollback')),
  source_revision UUID REFERENCES connector_revocation_revisions(id) ON DELETE RESTRICT,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES admin_users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX connector_revocation_revisions_channel_recent
  ON connector_revocation_revisions (channel, revision_no DESC);

-- Evidence that a signed-in user accepted the published terms and privacy
-- versions. The desktop client sends the versions it displayed; the server
-- keeps the accepted text version, time, IP, and user agent for disputes.
CREATE TABLE terms_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  terms_version TEXT NOT NULL,
  privacy_version TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip TEXT,
  user_agent TEXT,
  source TEXT NOT NULL DEFAULT 'desktop_sign_in'
);

CREATE UNIQUE INDEX terms_acceptances_user_version_idx
  ON terms_acceptances (user_id, terms_version, privacy_version);
CREATE INDEX terms_acceptances_user_idx ON terms_acceptances (user_id, accepted_at DESC);

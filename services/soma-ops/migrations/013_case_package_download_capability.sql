-- Short-lived, single-use delivery capabilities prevent a reusable bearer-authenticated package
-- URL from being shared. Only a hash is stored; the raw token exists only in the response.

CREATE TABLE case_package_download_capabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash CHAR(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE,
  case_product_id UUID NOT NULL REFERENCES case_products(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL CHECK (file_name ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$'),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);

CREATE INDEX case_package_download_capabilities_lookup_idx
  ON case_package_download_capabilities (token_hash, expires_at)
  WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE INDEX case_package_download_capabilities_user_idx
  ON case_package_download_capabilities (user_id, case_product_id, created_at DESC);

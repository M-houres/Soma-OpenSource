CREATE TABLE case_package_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_product_id UUID NOT NULL REFERENCES case_products(id) ON DELETE RESTRICT,
  case_id TEXT NOT NULL CHECK (case_id ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  version TEXT NOT NULL CHECK (char_length(version) BETWEEN 1 AND 64),
  url TEXT NOT NULL CHECK (url ~ '^https://'),
  sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  bytes BIGINT NOT NULL CHECK (bytes > 0 AND bytes <= 134217728),
  signature_base64 TEXT NOT NULL CHECK (char_length(signature_base64) BETWEEN 1 AND 4096),
  signing_key_id TEXT NOT NULL CHECK (char_length(signing_key_id) BETWEEN 1 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (case_product_id, url)
);

CREATE INDEX case_package_artifacts_product_created_idx
  ON case_package_artifacts (case_product_id, created_at DESC, id DESC);

CREATE TRIGGER case_package_artifacts_append_only
  BEFORE UPDATE OR DELETE ON case_package_artifacts
  FOR EACH ROW EXECUTE FUNCTION soma_reject_mutation();

CREATE TRIGGER case_package_artifacts_no_truncate
  BEFORE TRUNCATE ON case_package_artifacts
  FOR EACH STATEMENT EXECUTE FUNCTION soma_reject_truncate();

-- Preserve the package currently referenced by each product. The stored
-- descriptor is still re-verified against the trusted key and file on restore.
INSERT INTO case_package_artifacts (
  case_product_id, case_id, version, url, sha256, bytes, signature_base64, signing_key_id
)
SELECT
  p.id,
  p.case_id,
  p.version,
  p.metadata->'casePackageArtifact'->>'url',
  p.metadata->'casePackageArtifact'->>'sha256',
  parsed_package.bytes,
  p.metadata->'casePackageArtifact'->>'signatureBase64',
  p.metadata->'casePackageArtifact'->>'signingKeyId'
FROM case_products p
CROSS JOIN LATERAL (
  SELECT CASE
    WHEN p.metadata->'casePackageArtifact'->>'bytes' ~ '^[1-9][0-9]{0,8}$'
      THEN (p.metadata->'casePackageArtifact'->>'bytes')::BIGINT
    ELSE NULL
  END AS bytes
) parsed_package
WHERE p.metadata->'casePackageArtifact' IS NOT NULL
  AND p.metadata->'casePackageArtifact'->>'url' ~ '^https://'
  AND p.metadata->'casePackageArtifact'->>'sha256' ~ '^[a-f0-9]{64}$'
  AND parsed_package.bytes IS NOT NULL
  AND parsed_package.bytes <= 134217728
  AND char_length(p.metadata->'casePackageArtifact'->>'signatureBase64') BETWEEN 1 AND 4096
  AND char_length(p.metadata->'casePackageArtifact'->>'signingKeyId') BETWEEN 1 AND 128
ON CONFLICT (case_product_id, url) DO NOTHING;

ALTER TABLE case_products ADD COLUMN case_id TEXT;

UPDATE case_products
SET case_id = slug
WHERE case_id IS NULL;

ALTER TABLE case_products ALTER COLUMN case_id SET NOT NULL;

CREATE UNIQUE INDEX case_products_case_id_unique_idx ON case_products (case_id);

ALTER TABLE case_products
  ADD CONSTRAINT case_products_case_id_format
  CHECK (case_id ~ '^[a-z0-9][a-z0-9-]{1,79}$');

UPDATE case_entitlements
SET metadata = jsonb_set(case_entitlements.metadata, '{caseId}', to_jsonb(cp.case_id), true)
FROM case_products cp
WHERE cp.id = case_entitlements.case_product_id
  AND NOT (case_entitlements.metadata ? 'caseId');


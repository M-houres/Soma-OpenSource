-- Rights are granted against the case version that was purchased or claimed.
-- Later edits to the product metadata must not silently change historical rights.

ALTER TABLE case_entitlements ADD COLUMN case_version TEXT;

UPDATE case_entitlements e
SET case_version = p.version
FROM case_products p
WHERE p.id = e.case_product_id;

UPDATE case_entitlements
SET case_version = '1.0.0'
WHERE case_version IS NULL;

ALTER TABLE case_entitlements ALTER COLUMN case_version SET NOT NULL;

-- Keep the trial balance returned by a replayed usage request stable.
ALTER TABLE usage_records ADD COLUMN trial_points_remaining_after BIGINT;

-- Paid sales must be explicitly enabled only after the real operator identity,
-- support contact, refund policy, privacy request path, and legal review are
-- complete. The gate fails closed for existing deployments that lack this row.

INSERT INTO system_settings (key, value, description)
VALUES (
  'paid_sales',
  '{"enabled": false, "operatorLegalName": null, "operatorRegisteredAddress": null, "refundPolicyUrl": null, "privacyRequestUrl": null, "disclosureReviewedAt": null, "disclosureReviewedBy": null}'::jsonb,
  'Explicit paid-sales readiness and legal disclosure attestation. Disabled until real operator, support, refund, and privacy details are reviewed.'
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO system_setting_versions (
  setting_key, version_no, value, description, change_type, changed_by
)
SELECT s.key, 1, s.value, s.description, 'create', s.updated_by
FROM system_settings s
WHERE s.key = 'paid_sales'
  AND NOT EXISTS (
    SELECT 1 FROM system_setting_versions v WHERE v.setting_key = s.key
  )
ON CONFLICT (setting_key, version_no) DO NOTHING;

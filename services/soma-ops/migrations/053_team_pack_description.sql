-- Align the team pack copy with the 2026-12-01 six-tier catalog.
--
-- The 1,200,000-point tier shipped with the flagship description; give the
-- largest tier its own wording so the ladder reads correctly in the paywall.
-- Only the new tier is touched; older packages and retired rows stay as is.

UPDATE credit_packages
SET description = '1,200,000 点，适合团队协作与规模化研究',
    metadata = metadata || '{"catalogVersion":"2026-12-01-six-tier"}'::jsonb,
    updated_at = now()
WHERE code = 'SOMA_CREDITS_1200000';
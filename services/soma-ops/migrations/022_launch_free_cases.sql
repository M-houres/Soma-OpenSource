-- Launch policy: existing case products are free until the payment phase is enabled.
-- Keep this as a one-way launch migration; order and entitlement tables remain available.
UPDATE case_products
SET access_type = 'free',
    price_cents = 0
WHERE access_type = 'paid';

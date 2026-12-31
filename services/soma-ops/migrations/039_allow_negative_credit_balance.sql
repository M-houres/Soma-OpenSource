-- Model usage is metered after the upstream call has already been delivered.
-- The charge for a completed call must therefore always be written, even when
-- the available balance is lower than the metered usage. The account may carry
-- a negative balance (an unpaid debt) until the next top-up.
--
-- Admission still blocks a negative balance. Below the trust threshold an
-- in-flight call reserves its estimated cost, but the completed call may still
-- settle deeper than that estimate and must never be rejected.

DO $$
DECLARE
  target_constraint text;
BEGIN
  FOR target_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'credit_accounts'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%balance >= 0%'
  LOOP
    EXECUTE format('ALTER TABLE credit_accounts DROP CONSTRAINT %I', target_constraint);
  END LOOP;
END $$;

DO $$
DECLARE
  target_constraint text;
BEGIN
  FOR target_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'credit_ledger'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%balance_after >= 0%'
  LOOP
    EXECUTE format('ALTER TABLE credit_ledger DROP CONSTRAINT %I', target_constraint);
  END LOOP;
END $$;

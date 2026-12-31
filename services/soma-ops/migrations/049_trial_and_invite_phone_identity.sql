-- One trial grant and one invite redemption per verified phone number, even when
-- the account is deleted or its phone number is changed and later reused.
--
-- The hashes use the OTP pepper, so they can be compared across accounts without
-- retaining the phone number itself. Existing rows stay NULL and are unaffected;
-- scripts/backfill-phone-identity.ts backfills them from users.phone with
-- hashPhone(OTP_PEPPER, phone) before the application starts serving requests.

ALTER TABLE trial_grants ADD COLUMN phone_hash TEXT;

ALTER TABLE invite_redemptions ADD COLUMN invitee_phone_hash TEXT;

DO $$
DECLARE
  duplicate_trial_grants bigint;
  duplicate_invite_redemptions bigint;
BEGIN
  SELECT count(*) INTO duplicate_trial_grants
  FROM (
    SELECT phone_hash
    FROM trial_grants
    WHERE phone_hash IS NOT NULL
    GROUP BY phone_hash
    HAVING count(*) > 1
  ) duplicates;

  SELECT count(*) INTO duplicate_invite_redemptions
  FROM (
    SELECT invitee_phone_hash
    FROM invite_redemptions
    WHERE invitee_phone_hash IS NOT NULL
    GROUP BY invitee_phone_hash
    HAVING count(*) > 1
  ) duplicates;

  IF duplicate_trial_grants > 0 OR duplicate_invite_redemptions > 0 THEN
    RAISE EXCEPTION
      'phone hash identity duplicates must be resolved before this migration (trial_grants=%, invite_redemptions=%)',
      duplicate_trial_grants,
      duplicate_invite_redemptions;
  END IF;
END $$;

CREATE UNIQUE INDEX trial_grants_phone_hash_uidx
  ON trial_grants (phone_hash)
  WHERE phone_hash IS NOT NULL;

CREATE UNIQUE INDEX invite_redemptions_invitee_phone_hash_uidx
  ON invite_redemptions (invitee_phone_hash)
  WHERE invitee_phone_hash IS NOT NULL;

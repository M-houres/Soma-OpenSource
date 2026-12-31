-- The deletion re-authentication code needs its own OTP purpose so it cannot
-- be replayed as a login or phone-change code.
ALTER TABLE phone_verifications DROP CONSTRAINT phone_verifications_purpose_check;
ALTER TABLE phone_verifications ADD CONSTRAINT phone_verifications_purpose_check
  CHECK (purpose IN ('login', 'old_phone', 'new_phone', 'recovery', 'delete_account'));

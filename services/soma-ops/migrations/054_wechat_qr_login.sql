-- Website WeChat login is a separate identity from phone OTP. A WeChat identity is linked to the
-- existing phone-backed user only after the user proves control of that phone number.

CREATE TABLE user_wechat_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_id TEXT NOT NULL,
  open_id TEXT NOT NULL,
  union_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (app_id, open_id)
);

CREATE UNIQUE INDEX user_wechat_identities_union_id_uidx
  ON user_wechat_identities (app_id, union_id)
  WHERE union_id IS NOT NULL;

CREATE INDEX user_wechat_identities_user_idx
  ON user_wechat_identities (user_id);

CREATE TABLE wechat_login_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state_hash TEXT NOT NULL UNIQUE,
  app_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'needs_phone', 'ready', 'consumed', 'expired')),
  open_id TEXT,
  union_id TEXT,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  terms_version TEXT,
  privacy_version TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  authorized_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX wechat_login_challenges_pending_idx
  ON wechat_login_challenges (expires_at)
  WHERE status IN ('pending', 'needs_phone', 'ready');

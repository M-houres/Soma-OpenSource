-- Minimal first-party growth analytics. These events are product telemetry only;
-- rewards remain authoritative in the existing ledger, invite, and campaign tables.

CREATE TABLE growth_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL CHECK (
    event_name IN (
      'invite_shared',
      'invite_redeemed',
      'campaign_viewed',
      'campaign_submitted',
      'reward_claimed'
    )
  ),
  channel TEXT NOT NULL DEFAULT 'account'
    CHECK (length(channel) BETWEEN 1 AND 64),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX growth_events_user_created_idx
  ON growth_events (user_id, created_at DESC);
CREATE INDEX growth_events_name_created_idx
  ON growth_events (event_name, created_at DESC);

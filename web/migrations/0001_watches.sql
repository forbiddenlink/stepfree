-- Route-alert storage. Apply once with: psql "$DATABASE_URL" -f web/migrations/0001_watches.sql
-- Idempotent: safe to re-run.
CREATE TABLE IF NOT EXISTS watches (
  id            text PRIMARY KEY,
  email         text NOT NULL,
  email_hash    text NOT NULL,
  token_hash    text,
  stop_token    text NOT NULL,
  status        text NOT NULL CHECK (status IN ('pending', 'active', 'stopped')),
  from_id       text NOT NULL,
  to_id         text NOT NULL,
  from_name     text NOT NULL,
  to_name       text NOT NULL,
  key_complexes jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at    timestamptz NOT NULL,
  confirmed_at  timestamptz,
  notified      jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS watches_token_hash_idx ON watches (token_hash) WHERE token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS watches_stop_token_idx ON watches (stop_token);
CREATE INDEX IF NOT EXISTS watches_active_idx ON watches (status) WHERE status = 'active';

-- One row per confirmation email sent, keyed by canonical mailbox, for the durable per-address cap.
CREATE TABLE IF NOT EXISTS watch_sends (
  email_key text NOT NULL,
  watch_id  text NOT NULL,
  sent_at   timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS watch_sends_key_idx ON watch_sends (email_key, sent_at);

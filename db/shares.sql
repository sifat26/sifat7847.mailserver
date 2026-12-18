CREATE TABLE IF NOT EXISTS mailmark_shares (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{22}$'),
  owner_hash text NOT NULL,
  editor_hash text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  markdown text NOT NULL CHECK (char_length(markdown) BETWEEN 1 AND 100000),
  allow_edits boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mailmark_share_limits (
  key text PRIMARY KEY,
  requests integer NOT NULL,
  resets_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS mailmark_share_limits_expiry_idx ON mailmark_share_limits (resets_at);

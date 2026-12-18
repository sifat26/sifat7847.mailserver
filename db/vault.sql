CREATE TABLE IF NOT EXISTS mailmark_vaults (
  owner_id text PRIMARY KEY,
  revision integer NOT NULL DEFAULT 1,
  data jsonb NOT NULL DEFAULT '{"notes":[],"folders":[]}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

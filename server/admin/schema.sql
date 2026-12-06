CREATE TABLE IF NOT EXISTS aleatur_admin_access (
  subject text PRIMARY KEY,
  role text NOT NULL CHECK (role IN ('admin', 'editor')),
  name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS aleatur_admin_owner_binding (
  account_id text PRIMARY KEY,
  subject text NOT NULL UNIQUE,
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS aleatur_admin_sessions (
  token_hash text PRIMARY KEY,
  subject text NOT NULL,
  name text NOT NULL DEFAULT '',
  csrf_token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS aleatur_admin_sessions_subject_idx
  ON aleatur_admin_sessions (subject);

CREATE INDEX IF NOT EXISTS aleatur_admin_sessions_expiry_idx
  ON aleatur_admin_sessions (expires_at);

CREATE TABLE IF NOT EXISTS aleatur_admin_oauth (
  token_hash text PRIMARY KEY,
  nonce text NOT NULL,
  verifier text NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS aleatur_admin_oauth_expiry_idx
  ON aleatur_admin_oauth (expires_at);

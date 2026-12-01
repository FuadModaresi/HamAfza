-- Ham Afza (هم‌افزا) PostgreSQL Schema for Supabase
-- Run this manually in the Supabase SQL Editor if desired, or let the app auto-initialize on first request.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  theme TEXT NOT NULL DEFAULT 'forest',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active_role TEXT DEFAULT NULL CHECK (active_role IN ('admin', 'member')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS funds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  contribution_amount BIGINT NOT NULL,
  period TEXT NOT NULL CHECK (period IN ('monthly', 'weekly')),
  start_date TEXT NOT NULL,
  max_members INTEGER NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  admin_id TEXT NOT NULL REFERENCES users(id),
  current_cycle INTEGER NOT NULL DEFAULT 1,
  current_period INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  created_at TEXT NOT NULL,
  deleted_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  invite_code TEXT NOT NULL DEFAULT '',
  joined_at TEXT NOT NULL,
  UNIQUE (fund_id, user_id)
);

CREATE TABLE IF NOT EXISTS member_invites (
  id TEXT PRIMARY KEY,
  fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
  invite_code TEXT NOT NULL UNIQUE,
  target_name TEXT NOT NULL DEFAULT '',
  target_email TEXT NOT NULL DEFAULT '',
  target_phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  accepted_by_user_id TEXT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  accepted_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS contributions (
  id TEXT PRIMARY KEY,
  fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL,
  period_number INTEGER NOT NULL,
  amount BIGINT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'member_confirmed', 'admin_verified')),
  member_confirmed_at TEXT,
  admin_verified_at TEXT,
  UNIQUE (fund_id, user_id, cycle_number, period_number)
);

CREATE TABLE IF NOT EXISTS draws (
  id TEXT PRIMARY KEY,
  fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL,
  period_number INTEGER NOT NULL,
  winner_user_id TEXT NOT NULL REFERENCES users(id),
  pot_amount BIGINT NOT NULL,
  eligible_user_ids_json TEXT NOT NULL,
  nonce_hex TEXT NOT NULL,
  proof_hash TEXT NOT NULL,
  drawn_by_user_id TEXT NOT NULL REFERENCES users(id),
  drawn_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS super_admin_sessions (
  token_hash TEXT PRIMARY KEY,
  actor_label TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  target_fund_id TEXT NOT NULL,
  target_fund_name TEXT NOT NULL,
  actor_label TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS realtime_events (
  seq BIGSERIAL PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  fund_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  draw_id TEXT DEFAULT NULL,
  target_user_ids_json TEXT NOT NULL,
  actor_user_id TEXT DEFAULT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_user_id ON memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_member_invites_fund_id ON member_invites(fund_id);
CREATE INDEX IF NOT EXISTS idx_contributions_fund_cycle_period ON contributions(fund_id, cycle_number, period_number);
CREATE INDEX IF NOT EXISTS idx_draws_fund_id ON draws(fund_id);
CREATE INDEX IF NOT EXISTS idx_realtime_events_created_at ON realtime_events(created_at);

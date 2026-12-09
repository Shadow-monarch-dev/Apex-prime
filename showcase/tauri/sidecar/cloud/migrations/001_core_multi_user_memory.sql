-- APEX PRIME multi-user foundation schema.
-- Apply only to the intended Neon database/branch. All statements are idempotent.
CREATE TABLE IF NOT EXISTS apex_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS apex_auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES apex_users(id) ON DELETE CASCADE,
  token_id TEXT NOT NULL UNIQUE,
  device_label TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_auth_sessions_user_idx ON apex_auth_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS apex_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES apex_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_sessions_user_updated_idx ON apex_sessions(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS apex_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES apex_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_messages_session_created_idx ON apex_messages(session_id, created_at);

CREATE TABLE IF NOT EXISTS apex_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES apex_users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES apex_sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('chat','research','code','computer','workflow')),
  status TEXT NOT NULL CHECK (status IN ('queued','running','waiting_approval','succeeded','failed','cancelled')),
  input JSONB NOT NULL DEFAULT '{}'::jsonb,
  result JSONB,
  approval_decision JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_tasks_queue_idx ON apex_tasks(status, created_at) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS apex_tasks_user_created_idx ON apex_tasks(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS apex_task_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES apex_users(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES apex_tasks(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  message TEXT,
  data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_task_events_task_created_idx ON apex_task_events(task_id, created_at);

CREATE TABLE IF NOT EXISTS apex_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES apex_users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'fact',
  content TEXT NOT NULL,
  normalized_content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'automatic',
  pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, normalized_content)
);
CREATE INDEX IF NOT EXISTS apex_memories_user_updated_idx ON apex_memories(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS apex_schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO apex_schema_migrations(version) VALUES ('001_core_multi_user_memory')
ON CONFLICT (version) DO NOTHING;

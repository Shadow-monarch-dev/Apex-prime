-- APEX PRIME Supabase foundation schema.
-- Supabase Auth owns identities and password handling; never store passwords here.
-- Apply to the intended Supabase project using SQL Editor or Supabase migrations.

CREATE TABLE IF NOT EXISTS public.apex_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.apex_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_sessions_user_updated_idx ON public.apex_sessions(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.apex_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.apex_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_messages_session_created_idx ON public.apex_messages(session_id, created_at);

CREATE TABLE IF NOT EXISTS public.apex_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.apex_sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('chat','research','code','computer','workflow')),
  status TEXT NOT NULL CHECK (status IN ('queued','running','waiting_approval','succeeded','failed','cancelled')),
  input JSONB NOT NULL DEFAULT '{}'::jsonb,
  result JSONB,
  approval_decision JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_tasks_queue_idx ON public.apex_tasks(status, created_at) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS apex_tasks_user_created_idx ON public.apex_tasks(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.apex_task_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES public.apex_tasks(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  message TEXT,
  data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apex_task_events_task_created_idx ON public.apex_task_events(task_id, created_at);

CREATE TABLE IF NOT EXISTS public.apex_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'fact',
  content TEXT NOT NULL,
  normalized_content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'automatic',
  pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, normalized_content)
);
CREATE INDEX IF NOT EXISTS apex_memories_user_updated_idx ON public.apex_memories(user_id, updated_at DESC);

-- Enable RLS on all user-owned tables.
ALTER TABLE public.apex_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apex_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apex_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apex_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apex_task_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apex_memories ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.apex_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apex_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apex_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apex_tasks TO authenticated;
GRANT SELECT ON public.apex_task_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apex_memories TO authenticated;

DROP POLICY IF EXISTS apex_profiles_select_own ON public.apex_profiles;
CREATE POLICY apex_profiles_select_own ON public.apex_profiles
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS apex_profiles_insert_own ON public.apex_profiles;
CREATE POLICY apex_profiles_insert_own ON public.apex_profiles
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS apex_profiles_update_own ON public.apex_profiles;
CREATE POLICY apex_profiles_update_own ON public.apex_profiles
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS apex_sessions_select_own ON public.apex_sessions;
CREATE POLICY apex_sessions_select_own ON public.apex_sessions
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_sessions_insert_own ON public.apex_sessions;
CREATE POLICY apex_sessions_insert_own ON public.apex_sessions
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_sessions_update_own ON public.apex_sessions;
CREATE POLICY apex_sessions_update_own ON public.apex_sessions
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_sessions_delete_own ON public.apex_sessions;
CREATE POLICY apex_sessions_delete_own ON public.apex_sessions
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS apex_messages_select_own ON public.apex_messages;
CREATE POLICY apex_messages_select_own ON public.apex_messages
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.apex_sessions s
      WHERE s.id = session_id AND s.user_id = (SELECT auth.uid()))
  );
DROP POLICY IF EXISTS apex_messages_insert_own ON public.apex_messages;
CREATE POLICY apex_messages_insert_own ON public.apex_messages
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM public.apex_sessions s
      WHERE s.id = session_id AND s.user_id = (SELECT auth.uid()))
  );
DROP POLICY IF EXISTS apex_messages_update_own ON public.apex_messages;
CREATE POLICY apex_messages_update_own ON public.apex_messages
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.apex_sessions s
      WHERE s.id = session_id AND s.user_id = (SELECT auth.uid()))
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.apex_sessions s
      WHERE s.id = session_id AND s.user_id = (SELECT auth.uid()))
  );
DROP POLICY IF EXISTS apex_messages_delete_own ON public.apex_messages;
CREATE POLICY apex_messages_delete_own ON public.apex_messages
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.apex_sessions s
      WHERE s.id = session_id AND s.user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS apex_tasks_select_own ON public.apex_tasks;
CREATE POLICY apex_tasks_select_own ON public.apex_tasks
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_tasks_insert_own ON public.apex_tasks;
CREATE POLICY apex_tasks_insert_own ON public.apex_tasks
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT auth.uid()) = user_id AND EXISTS (
      SELECT 1 FROM public.apex_sessions s WHERE s.id = session_id AND s.user_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS apex_tasks_update_own ON public.apex_tasks;
CREATE POLICY apex_tasks_update_own ON public.apex_tasks
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_tasks_delete_own ON public.apex_tasks;
CREATE POLICY apex_tasks_delete_own ON public.apex_tasks
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS apex_task_events_select_own ON public.apex_task_events;
CREATE POLICY apex_task_events_select_own ON public.apex_task_events
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS apex_memories_select_own ON public.apex_memories;
CREATE POLICY apex_memories_select_own ON public.apex_memories
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_memories_insert_own ON public.apex_memories;
CREATE POLICY apex_memories_insert_own ON public.apex_memories
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_memories_update_own ON public.apex_memories;
CREATE POLICY apex_memories_update_own ON public.apex_memories
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS apex_memories_delete_own ON public.apex_memories;
CREATE POLICY apex_memories_delete_own ON public.apex_memories
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

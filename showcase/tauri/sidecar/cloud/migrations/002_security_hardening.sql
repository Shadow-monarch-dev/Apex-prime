-- APEX PRIME least-privilege hardening.
-- Apply after 001_core_multi_user_memory.sql. Existing user data is preserved.
-- RLS policies remain the row-level ownership boundary.

REVOKE ALL PRIVILEGES ON TABLE
  public.apex_profiles,
  public.apex_sessions,
  public.apex_messages,
  public.apex_tasks,
  public.apex_task_events,
  public.apex_memories
FROM anon, authenticated;

-- Profiles: users can read their own profile, set their initial display name,
-- and later edit display-only fields. Role/status remain server-managed.
GRANT SELECT ON public.apex_profiles TO authenticated;
GRANT INSERT (id, display_name) ON public.apex_profiles TO authenticated;
GRANT UPDATE (display_name, updated_at) ON public.apex_profiles TO authenticated;

-- Sessions: normal CRUD, scoped by existing owner-only RLS policies.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apex_sessions TO authenticated;

-- Conversation history is append-only through the user API.
GRANT SELECT, INSERT ON public.apex_messages TO authenticated;

-- Tasks: clients may create/read tasks and update workflow result fields only.
GRANT SELECT ON public.apex_tasks TO authenticated;
GRANT INSERT (user_id, session_id, kind, status, input) ON public.apex_tasks TO authenticated;
GRANT UPDATE (status, result, approval_decision, updated_at) ON public.apex_tasks TO authenticated;

-- Task event history is append-only.
GRANT SELECT, INSERT ON public.apex_task_events TO authenticated;

-- Memories remain user-managed, with ownership enforced by RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apex_memories TO authenticated;

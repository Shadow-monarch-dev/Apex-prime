# APEX PRIME multi-user upgrade plan

Target branch: `apex-prime/foundation` only. Never merge to `main` without explicit approval.

## User decisions
- Multi-user accounts with separate private workspaces.
- Automatic memory capture for useful, non-sensitive facts.
- Web + desktop clients share one cloud identity and data store.
- Database provider: Supabase (Neon removed from this plan).

## Current verified baseline
- Groq chat works.
- API currently creates a file repository at startup; it is not using Supabase.
- JWT code verifies tokens but does not issue user signup/login credentials.
- Memory view is currently a placeholder; persistent cross-chat memory is not implemented.
- Browser client currently asks for a shared owner token.
- Existing task worker executes only explicitly registered handlers; arbitrary shell/code execution is not enabled.

## Target architecture
1. Supabase Auth is the identity provider. Password handling, email verification, token issuance and refresh are delegated to Supabase Auth.
2. Supabase PostgreSQL stores profiles, chat sessions, messages, tasks, task events and memories.
3. All user-owned tables enable Row Level Security (RLS). Policies use `auth.uid()` so each user can access only their own rows.
4. Render API validates Supabase access tokens with Supabase Auth's `getUser(token)` verification path. Do not trust decoded JWT claims without signature verification.
5. Use the Supabase publishable key in the browser only. Keep any Supabase secret/service-role key server-side only; never expose it in frontend bundles or logs. Prefer user-scoped access tokens and RLS for user data.
6. Memories are user-owned records. Automatic extraction is conservative: never save passwords, API keys, access tokens, payment details, or sensitive personal data. Users can inspect, edit, pin, delete, export, or disable memory.
7. Chat retrieves a bounded set of relevant memories for the authenticated user only. It must never mix another user's context.
8. Web and desktop clients use the same auth and API contracts. Device sessions can be listed and revoked.
9. Agents remain capability-based and fail closed. Consequential external actions require explicit permissions/approval.

## Delivery phases

### Phase 0 — Supabase schema foundation
- Replace the previous Neon-oriented migration with a Supabase Auth-compatible schema.
- Add profile, session, message, task, task-event and memory tables.
- Enable RLS and create per-user policies for each table.
- No Supabase credentials are committed to Git.
- Apply the migration to the intended Supabase project and verify the policies before enabling app traffic.

### Phase 1 — Supabase Auth and per-user API
- Add signup/login/logout/current-user flows using Supabase Auth.
- Verify bearer access tokens server-side using Supabase Auth; enforce account status and expiry.
- Add a Supabase repository adapter. Every read/write must run under the authenticated user's context so RLS applies.
- Remove shared owner-token auth from production after a controlled migration path; keep local development auth separate.
- Add rate limits and safe authentication errors.

### Phase 2 — persistent chat and long-term memory
- Move chat sessions, messages and tasks from JSON file storage to Supabase.
- Add automatic conservative fact extraction and secret/sensitive-data filters.
- Add memory list/search/create/update/delete/pin/export/disable controls.
- Retrieve only the signed-in user's memories in new chats.
- Add cross-chat and cross-device isolation tests.

### Phase 3 — web and desktop clients
- Replace shared-token settings with account signup/login.
- Add profile, active devices, and memory management screens.
- Wire desktop client to the same API; never store provider secrets in client-side code.
- Preserve secure session handling and logout/revocation.

### Phase 4 — agent and tools hardening
- Audit each registered agent/tool against its actual implementation.
- Add explicit permission scopes, audit events, approval gates, cancellation, timeouts, retries and per-user quotas.
- Do not advertise unimplemented agents or pretend a task is complete.

### Phase 5 — verification and release
- Run the existing test suite plus integration tests against a separate Supabase test project or isolated schema.
- Test signup/login, email verification, expiry/refresh/revocation, two-user data isolation, memory filters/CRUD, chat recall and web/desktop parity.
- Deploy only the feature branch, verify health and smoke tests, then ask before any merge to `main`.

## Acceptance criteria
- A user signing in on a second device sees only their own sessions and memories.
- A second account cannot read, infer, update or delete the first account's data by changing IDs.
- A memory saved in one chat can be retrieved in a new chat for the same account.
- Credentials, tokens, payment details and sensitive personal data are never automatically saved.
- Logout and session revocation invalidate the associated session.
- Database unavailability fails clearly; production does not silently fall back to ephemeral JSON storage.

## Rollback
- Keep the previous feature-branch commit available.
- Do not drop or overwrite unrelated Supabase tables.
- Schema migration is additive and repeatable.
- Do not enable the new production repository adapter until Supabase credentials and isolated integration tests are verified.
- Never alter or merge `main` without explicit user approval.

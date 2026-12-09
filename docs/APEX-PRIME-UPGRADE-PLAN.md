# APEX PRIME multi-user upgrade plan

Target branch: `apex-prime/foundation` only. Never merge to `main` without explicit approval.

## User decisions
- Multi-user accounts, with separate private workspaces.
- Automatic memory capture for useful, non-sensitive facts.
- Web + desktop clients share one cloud identity and data store.
- Neon `DATABASE_URL` is not yet configured in Render.

## Current verified baseline
- Groq chat works.
- API currently creates a file repository at startup; it is not using Neon.
- JWT code only verifies tokens; it does not issue tokens or provide signup/login.
- Memory view explicitly says cloud memory is not enabled.
- The current browser client asks for a shared owner token.
- The task worker runs only registered handlers; arbitrary shell/code execution is not enabled.

## Target architecture
1. Neon PostgreSQL is the source of truth for users, sessions, messages, tasks, approvals, device sessions, and memories.
2. Passwords are stored only as strong salted password hashes. Access tokens are short-lived, signed, revocable, and scoped to a user.
3. Every query is scoped by authenticated user ID. Tests must prove user A cannot read or mutate user B's rows.
4. Memories are user-owned records. Automatic extraction is conservative: never save credentials, tokens, passwords, payment details, or sensitive personal data. Users can inspect, edit, pin, delete, export, or disable memory.
5. Chat retrieves a bounded set of relevant memories and injects them as context; it does not mix another user's data.
6. Web and desktop clients use the same auth and API contracts. Device sessions can be listed and revoked.
7. Agents remain capability-based and fail closed. Every external or consequential action requires explicit permissions/approval.

## Delivery phases

### Phase 0 — schema and deployment preparation
- Add idempotent PostgreSQL migration for users, auth sessions, chats, messages, tasks, task events, and memories.
- Configure Neon and Render secrets without committing credentials.
- Confirm database connectivity and migration success before switching the live repository adapter.

### Phase 1 — multi-user identity and data isolation
- Add signup/login/logout/current-user endpoints, password hashing, token issuance/revocation, device-session controls, and account status checks.
- Add PostgreSQL repository adapter and remove the file repository from production mode.
- Keep the legacy owner token behind an explicit temporary compatibility flag; disable it after account migration.
- Add rate limits and safe auth error messages.

### Phase 2 — long-term memory
- Add automatic, conservative fact extraction and secret/sensitive-data filters.
- Add memory CRUD, search, pinning, export, disable/clear controls.
- Retrieve only the signed-in user's memories in new chats.
- Add cross-chat and cross-device isolation tests.

### Phase 3 — web and desktop clients
- Replace shared-token settings with account login/signup.
- Add profile, devices, and memory management screens.
- Wire desktop client to the same API; never store provider secrets in client-side code.
- Preserve session-safe token storage and logout/revocation.

### Phase 4 — agent and tools hardening
- Audit each registered agent and tool against actual implementations.
- Add explicit permission scopes, audit events, approval gates, cancellation, timeouts, retries, and per-user quotas.
- Do not advertise unimplemented agents or pretend a task is complete.

### Phase 5 — verification and release
- Run the full existing test suite plus DB integration tests against an isolated Neon branch.
- Test signup/login, password failures, expiry/revocation, two-user data isolation, memory extraction filters, CRUD, chat recall, and desktop/web parity.
- Deploy the feature branch, verify health and smoke tests, then ask before any merge to `main`.

## Acceptance criteria
- A user on a second device sees only their own sessions and memories after signing in.
- A second account cannot infer, read, update, or delete the first account's data by changing IDs.
- A memory saved in one chat is retrieved in a new chat for the same account.
- Sensitive values are not automatically saved.
- Logout/device revoke invalidates the associated token.
- Database unavailability fails clearly; production does not silently fall back to ephemeral JSON storage.

## Rollback
- Keep the previous feature-branch commit available.
- Do not drop or overwrite existing Neon tables.
- Database migration is additive and idempotent.
- Do not enable the new production repository adapter until DATABASE_URL and isolated DB tests are verified.

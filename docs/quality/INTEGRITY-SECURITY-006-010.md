# RISA-006–010: database integrity and security

- RISA-006: Review requests using one invoker-rights PostgreSQL RPC. A row lock serializes
  competing decisions. Withdrawn enrolments remain withdrawn; completed ones remain completed.
- RISA-007: Required PostgreSQL integration job applies the actual migration to a disposable
  minimal schema contract. It verifies permissions, repeated reviews, forced rollback and
  audit isolation. It is not a full Supabase migration replay: early base migrations are
  absent from this repository. Backfill these before claiming full schema reproducibility.
- RISA-008: Extend coverage to the enrolment review server action; keep all four 80% floors.
- RISA-009: Reject legacy elevated JWT API keys and anonymous Auth identities; disallow HTTP
  redirects on authenticated and catalogue requests. Existing student sign-in remains
  unchanged. Email ownership verification, CAPTCHA, password recovery and administrator MFA
  still require a separately tested rollout and provider configuration. Do not enable MFA
  enforcement until administrators can enrol and complete challenges.
- RISA-010: Database triggers append admin mutation events on the selected academic tables.
  Application roles cannot insert, edit or delete these events. Only administrators can
  read them; no email, credential or full content is stored. Actor UUIDs are personal data.
  Set retention, access review and export procedures before broad institutional rollout.
  SQL-editor/service-role operations without an Auth user, login events, storage writes,
  and laboratory execution are not covered. No audit dashboard is introduced in this phase.

## Deployment order

1. Verify the PR, including the new database integration job, and review the exact SQL.
2. Apply the migration to the dedicated RISA Supabase project before merging/deploying the
   RPC-based application. The migration is additive and the prior UI can still operate.
3. Verify function permissions, RLS and advisors on the target project; run a controlled
   enrolment smoke test with authorized test accounts, not real student records.
4. Merge and deploy only after confirming the RPC is available. If rollout is interrupted,
   keep the additive database changes and revert the app rather than deleting audit data.

## Applied migration evidence

The additive migration was applied to the dedicated RISA Supabase project on
29 November 2026 after the isolated PostgreSQL migration and transaction tests passed.
Migration history: `20261129031901_risa_atomic_enrolment_and_admin_audit`.

Read-only catalog checks confirmed all 15 audit triggers, enabled audit RLS, no
anonymous RPC access, and no authenticated insert/update/delete privileges on the
audit table. The review function uses invoker permissions; the private audit
trigger is not directly executable by application roles. The security advisor
reported one outstanding provider warning: leaked password protection is disabled.
No live enrolment decisions, student records or Auth provider settings were changed.
The deployed app still needs the reviewed GitHub PR to use the atomic RPC.

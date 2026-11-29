# RAAMS-01–05: assessment foundation

This release introduces five tables: module assessment plans, assessments, the
reusable question bank, immutable published question snapshots and submissions.
Access is based on existing module lecturer assignments, administrator roles
and active enrolments. All application writes use authorized RPCs; no direct
application table mutation is granted. Private authoring functions check the
actor and course, serialize draft operations, and require all assessment
weights to total 100% before publication. Published plans are immutable from
the application. The question bank is staff-only; marking guidance is never
copied into student-readable snapshots.

Lecturers open an assigned module and select Assessment centre. Create a period
plan, add assessments with percentage weights and SAST availability dates, save
questions to the module bank, attach them to each assessment and publish the
complete plan. Remove draft questions, assessments or plans to revise mistakes.
The student dashboard links active modules to their published assessment plans.
Questions are visible from opening time onward; only the database determines
whether submission is still open. The database enforces one immutable final
submission, exact question membership, bounded text responses and no self-
submission by assigned staff. Receipts display server-recorded submission time.

Initial response types are short text, numeric, derivation, essay and code,
all captured as text. Multiple choice, rich LaTeX rendering, file uploads,
autosave, timed examination sessions, executable grading, mark calculation,
moderation, release of results, academic appeals and transcript generation
are deferred. Direct lecturer publication is a provisional pilot workflow,
not a substitute for approved institutional moderation policy. The draft
builder uses add/remove operations rather than in-place editing. Question bank
listing is capped at 300, plans at 100, assessments at 500 per module, and
recent submissions at 100 per assessment; pagination is future work.

The CI database fixture replays the actual migration and tests lecturer scope,
draft secrecy, exact publication weight, future-question secrecy, submission
window and duplication, immutable records, and role isolation. It reruns the
tests after restoring a synthetic database. Full hosted migration replay and
real-account browser acceptance are still required.

The additive migration was applied to the RISA Supabase project on
29 November 2026, after the isolated database and backup-restore tests passed.
Migration history: `20261129114507_raams_foundation`. Read-only catalog checks
confirmed RLS on all five tables, no anonymous reads and no direct application
INSERT, UPDATE or DELETE permissions. No new security advisor findings were
introduced. Existing leaked-password protection and private lab-slot notices
remain. No production assessment or grading policy was created.

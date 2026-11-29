# RAAMS-11–15: approved results and academic performance

- Gradebook: module-scoped roster of active/completed learners, paginated by
  50, submission counts, covered weight, provisional final marks and review
  status. Set-based whole-cohort counts, mean, min/max and descriptive bands
  exclude incomplete grades from statistics; no pass threshold is assumed.
- Moderation: staff submit a complete immutable grade snapshot only after all
  assessment windows close. A separate administrator who did not propose or
  manually mark the learner's result must approve or return it with a note.
  Only the approving moderator can release it. A returned review remains
  recorded; reopening and mark corrections await RAAMS-17. This is result
  moderation, not pre-assessment moderation or institutionally adopted policy.
- Student dashboard: private My academic results page lists only the learner's
  released plan snapshot with component contributions and date. Completed
  learners retain access to their own records. No draft or provisional marks
  are released. The page lists up to 100 recent results and requests.
- Reassessment: learner may submit one request per published result; an
  independent administrator records approval/decline with a note and future
  SAST window for approved scheduling. No automatic eligibility, extra online
  attempt, grade cap or mark substitution is implemented. Those require
  institutional policy and further execution/reassessment integration.
- Analytics: staff-only aggregate result distribution across the full roster,
  not just the displayed page. No personally identifiable information beyond
  learner IDs; no rankings or public cohort data.

All new tables have RLS and no direct application mutation privileges.
RPCs check role/ownership and derive grade snapshots from stored marks.
Moderation records and published snapshots are retained. The gradebook is
linked from a published plan; student results are linked from My Learning and
module assessments. The reassessment staff queue lists up to 100 requests.
CI tests use disposable synthetic learners and run after backup restoration.
Migration applied to RISA Supabase after isolated integration and recovery tests
passed. Recorded version: `20261129143637_raams_results`. All three new tables
have RLS, no anonymous reads and no direct authenticated writes. No new security
advisor findings. Final application CI remains required before merge.
No live learner results or reassessments were created by the migration.

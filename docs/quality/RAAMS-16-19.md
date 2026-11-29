# RAAMS-16–19: academic records, appeals and integrity

RAAMS-16 provides a private, printable learner academic record based on
approved released results and the current amendment version. It is paginated
(100 results per page). It is not a signed or certified transcript; credits,
qualification awards, registrar certification and third-party verification
remain outside this release.

RAAMS-17 provides one appeal per published plan, for one assessment component.
Students state the reason; assigned staff propose a bounded component mark and
evidence note. An independent administrator (not the proposer, learner or
original manual marker) approves or dismisses. Approval calculates the weighted
mark from original denominators, adds a new immutable release, and preserves
the original snapshot and individual question marks. Gradebook analytics
remain explicitly based on the original marking; the student academic record
and appeal workspace show the latest result. Pending proposal contents are
staff-only. Pre-release returned reviews, multi-component/repeated appeals,
formal deadlines and further correction rounds need policy and additional work.

RAAMS-18 requires an explicit own-work declaration for new assessments at the
database boundary; old published assessments remain compatible with the legacy
RPC. New UI always submits through the attested RPC. New submissions receive a
server-calculated SHA-256 fingerprint of canonical answer JSON, submission,
assessment and learner identifiers and attestation. This is a receipt, not a
digital signature, plagiarism detector or evidence of authorship. Historical
submissions are not falsely backfilled as attested. No webcam, microphone,
keystroke monitoring or external proctoring is introduced.

RAAMS-19 extends required CI database and restore tests to check original mark
preservation, independent approval, hidden pending proposals, cross-learner
isolation, anonymous denial, receipt generation and declaration enforcement.
Existing tests use explicit attested submission for new assessments. Unit tests
cover RPC routing and invalid inputs. Real-account browser acceptance and
concurrency/load testing are still required.

Release: PR #122 merged into main. The integrity migration was applied after
isolated SQL integration and restore tests passed, under version
`20261129225943_raams_integrity`. Catalog verification confirmed RLS, denied
anonymous reads and direct authenticated writes on both new tables. No new
Supabase security advisor findings. Until the new UI is deployed, do not create
new assessments: the legacy submission RPC rejects newly required declarations.
Existing assessments remain compatible. No real grades or student records were
modified by the additive schema migration. No institutional grading, appeal or
integrity regulation is adopted by this implementation.

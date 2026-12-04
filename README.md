# RISA Institute of Applied Sciences

RISA is an evolving academic platform for applied science and technology
education. This repository contains the institute's public website, learning
management, academic administration, assessment infrastructure and practical
computing environments.

**Status (5 December 2026):** Active development with implemented academic
workflows and a hosted deployment. Institutional launch readiness, formal
academic policies and live-account acceptance remain separate from code
completion. Proposed pathways are not confirmed qualifications or claims of
accreditation.

[Website](https://super-duper-spork-iota.vercel.app) ·
[Quality gates](docs/quality/QUALITY-GATES.md) ·
[Testing guide](docs/quality/TESTING-GUIDE.md)

## Platform capabilities

The following features are integrated into the main branch as of this revision.
Availability depends on user roles, enrolment, publication status and deployment
configuration.

- **Public website:** institute information, course and module catalogue,
  proposed Applied Physics pathways, updates and contact information.
- **Student services:** Supabase email/password authentication, enrolment
  workflows, private learning content and released academic results.
- **Academic administration:** role-protected administration centre, curriculum
  and content management, lecturer assignments and atomic enrolment review.
- **Study Notes Studio:** module/topic selection, Markdown and LaTeX authoring,
  previews, draft and publication workflows, and image uploads.
- **Assessment management:** module assessment plans, staff-only question bank,
  immutable published questions, text submissions, timed attempts, objective
  marking rules, manual rubrics and weighted provisional results.
- **Academic results:** lecturer gradebook, cohort analytics, independent
  moderation, explicit result release, and reassessment request and scheduling.
- **Practical computing:** Python Studio and administrator-only isolated Linux
  and PowerShell labs, including native shell interaction, script editing and
  PowerShell debugging, project backup and Git workflows.
- **SQL Studio:** SQLite, PostgreSQL and MySQL practice databases, schema
  exploration, visual query generation, relationship diagrams, profiling,
  persistent native transactions and staged restores. Private cloud projects
  support ten slots per engine and five previous revisions per slot. See
  [SQL Studio documentation](docs/sql-terminal.md) for runtime limits.
- **Operational controls:** atomic lab reservations, bounded runtime responses,
  selected database audit triggers and a public liveness endpoint.

## Assessment development

The RISA assessment and academic management milestones currently include:

- [RAAMS-01–05](docs/quality/RAAMS-01-05.md): assessment plans, question bank
  and submission foundation.
- [RAAMS-06–10](docs/quality/RAAMS-06-10.md): timing, objective and rubric
  marking, text-based practical evidence and weighted calculations.
- [RAAMS-11–15](docs/quality/RAAMS-11-15.md): gradebook, moderation, released
  results and reassessment scheduling.

Code/practical assessment answers are captured as text; they are not executed
by the marking system. Reassessment execution and grade substitution, formal
grading policies, academic credits and qualification certification remain
future work. No pass threshold is assumed.

### Integrated releases and acceptance

- [PR #123](https://github.com/RISA-INSTITUTE-WEBSITE/super-duper-spork/pull/123):
  [RAAMS-16–19](docs/quality/RAAMS-16-19.md), private printable academic
  records, independently approved appeal amendments and submission integrity
  receipts. Records are not certified transcripts; receipts are not proof of
  authorship.
- [PR #124](https://github.com/RISA-INSTITUTE-WEBSITE/super-duper-spork/pull/124):
  terminal usability, output search, export, adaptive polling and mobile input.
- [PR #126](https://github.com/RISA-INSTITUTE-WEBSITE/super-duper-spork/pull/126)
  and [PR #127](https://github.com/RISA-INSTITUTE-WEBSITE/super-duper-spork/pull/127):
  SQL Studio, persistence and database IDE (SQL-01–24).

These releases are merged. The latest SQL Studio production deployment is
reported ready, and its database migrations and runtime configuration are
in place. Authenticated production acceptance remains unverified. Runtime
maintenance rehearsals do not automatically rotate production snapshots.

## Technology

- **Frontend and server:** Next.js 16 (App Router), React 19, TypeScript and
  Tailwind CSS 4.
- **Content:** Markdown, KaTeX and LaTeX rendering.
- **Backend:** dedicated Supabase project using Auth, PostgreSQL, row-level
  security, authorized database RPCs and storage.
- **Hosting and labs:** Vercel and isolated Vercel Sandbox environments.
- **Engineering:** ESLint, Prettier, Vitest, Playwright, GitHub Actions and
  separate Python quality workflows.

## Local development

Use Node.js 22 (at least 22.12.0), npm and Git.

```bash
git clone https://github.com/RISA-INSTITUTE-WEBSITE/super-duper-spork.git
cd super-duper-spork
npm ci
npm run dev
```

Open http://localhost:3000.

Public routes and local fixtures do not replace authenticated integration
testing. For configured account functionality, follow the
[student account activation guide](docs/student-accounts.md) and
[Vercel deployment guide](docs/deployment/VERCEL.md). Use authorized development
credentials and keep environment secrets out of Git. Do not use live student
records for local tests.

## Quality and testing

```bash
npm run check
npm exec playwright install chromium
npm run test:e2e
```

The check script runs formatting, lint, type checking, unit coverage and the
production build. See the testing guide for database, HTTP and security tests
and their prerequisites.

GitHub Actions enforces workflow validation, code quality, security scanning,
dependency and licence review, unit coverage, build and applicable integration,
browser and extended runtime checks. Coverage floors apply to the configured
scope, not the entire application. A skipped conditional check is not evidence
of successful verification.

- [Website CI](.github/workflows/website-ci.yml)
- [Python CI](.github/workflows/ci.yml)
- [CI recovery and dependency audit](docs/quality/CI-RECOVERY-2026-11-29.md)
- [Database integrity and security](docs/quality/INTEGRITY-SECURITY-006-010.md)
- [Runtime operations and recovery](docs/quality/RUNTIME-OPERATIONS-011-015.md)

Tests are organised in `tests/unit/`, `tests/e2e/`, `tests/integration/`
and `tests/security/`. Keep root configuration files in their conventional
locations and workflows under `.github/workflows/`.

## Security and release readiness

Academic data is protected by role and ownership checks, row-level security
and restricted mutation interfaces. Selected administrative mutations are
audited. Lab environments retain administrator authorization, network denial
and bounded session and command execution; they are not general-purpose
learner-accessible production servers.

Before a broader release:

- Confirm branch protection and independent review requirements; see
  [issue #2](https://github.com/RISA-INSTITUTE-WEBSITE/super-duper-spork/issues/2).
- Resolve outstanding licence and dependency evidence, including the advisory
  discrepancy documented in the CI recovery report. A clean audit alone does
  not establish that a vulnerable dependency has been patched.
- Test email ownership verification, account recovery, administrator MFA and
  other Auth hardening before enforcing new settings.
- Backfill missing early base migrations and verify full schema reproducibility.
  Existing isolated PostgreSQL tests use a representative schema.
- Verify live role-based workflows, production backup retention, encrypted
  storage backups, recovery exercises, runtime capacity and monitoring.
  Synthetic restore tests do not establish production recovery objectives.
- Obtain approved academic policies and verify assessment, appeal, progression
  and qualification rules before making institutional claims.

Follow the [deployment guide](docs/deployment/VERCEL.md) and apply compatible
database migrations in the order specified by each release. Green CI or a
successful preview is not unrestricted launch approval.

## Proposed development priorities

1. Complete reassessment execution and configurable grading policy.
2. Add academic credit, progression and qualification completion tracking.
3. Develop verifiable academic records and pre-assessment moderation.
4. Improve scheduling, notifications and institutional reporting.
5. Strengthen identity security, accessibility, performance and recovery.

These priorities are proposals, not approved policies or implemented features.

## Contributing

Create a feature branch from current `main`, keep changes focused, add
regression tests, and open a pull request. Do not bypass failed quality gates
or commit credentials or student information. Follow the
[development guide](docs/DEVELOPMENT.md) for historical setup and conventions;
its initial scaffold status is superseded by this README.

Original team requirements are recorded in the
[RISA requirements repository](https://github.com/RISA-INSTITUTE-WEBSITE/RISA-Institution-website/blob/main/.github/team_requirements.md).

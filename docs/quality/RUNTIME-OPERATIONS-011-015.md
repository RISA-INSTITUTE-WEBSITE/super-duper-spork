# RISA operations: milestones 011–015

## Runtime and capacity

Provider requests reject redirects, redact transport errors, normalize malformed
command responses, limit total response size to 2 MB and preserve the existing
24 KB output cap. Stop is idempotent for provider 404/410 responses. PowerShell
test directories are removed after the native test process exits. Existing
five-minute VM lifetime, 10-second command limit, one vCPU and deny-all network
remain unchanged.

An atomic reservation permits one new VM per administrator across tabs and
instances. It expires after seven minutes to cover startup delay and VM lifetime.
Only confirmed shutdown releases it early; ambiguous provider failures retain
the reservation until expiry. Existing pre-deployment sessions remain valid.
This is a server-path per-admin limit, not a global budget or guarantee against
an administrator bypassing the web application. Enforce provider spending limits
and monitor actual usage before opening laboratories to learners.

## Observability

`GET /api/health` is a public liveness check only (no dependency readiness claim).
Vercel runtime logs can filter the structured `risa.runtime.failure` event:
transport, provider and command-stream failures; duration and HTTP status only.
Command contents, secrets, provider response bodies and user identifiers are
never included. Set alerts for repeated failures/429, availability and spend
in the provider dashboard; no paid monitoring service is provisioned.

## Backup and disaster recovery

CI performs a real logical pg_dump/pg_restore of a synthetic PostgreSQL database
into a second disposable database, rerunning transaction, audit and capacity
tests. No production data or backups are uploaded to GitHub.

Proposed objectives: RPO 24 hours, RTO 4 hours, subject to owner approval and
measured production recovery exercises. Before live release, verify the
Supabase plan, scheduled backup dates and retention in the dashboard. Database
backups do not contain Storage object contents; maintain encrypted off-site
copies of private course files, note images and avatars separately. Restrict
access, document retention and validate checksums. Preserve migration history,
Auth configuration, bucket policies, and the Vercel environment configuration
in approved secret storage (never Git or CI artifacts).

Recovery procedure:

1. Declare incident; freeze writes and record last known good release.
2. Identify the backup and restore point; obtain authorized operator approval.
3. Restore to an isolated project first, never overwrite production for practice.
4. Restore matching Storage objects and confirm access policies, Auth flows,
   enrolment transaction, audit records, and lab capacity.
5. Compare record counts/checksums and measure elapsed time; approve cutover.
6. Point deployment to verified restored resources, rotate affected credentials,
   rerun CI and public/private smoke tests, then reopen writes.
7. Record actual recovery point/time, discrepancies and remediation.

Production backups, PITR entitlement, off-site destination, alert routing and
a full hosted restore drill remain unverified. Review:
https://supabase.com/docs/guides/platform/backups
https://supabase.com/dashboard/project/zaruopeqlndkxltqlpeh/database/backups/scheduled

The lab-slot migration was applied to the dedicated RISA Supabase project on
29 November 2026 as `20261129105747_risa_lab_capacity`. Catalog checks confirmed
RLS, denied direct application-role access and denied anonymous RPC execution.
The private table intentionally has no permissive RLS policies. No live student
records were changed. If the migration is absent in another environment, new
sessions fail closed; existing sessions still expire naturally.

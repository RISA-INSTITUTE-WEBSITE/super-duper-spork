# RISA-016–025: operational readiness increment

## Implemented scope

- 016: administrator TOTP enrollment, verified-factor challenge, cleanup of
  unfinished factors, session assurance display. Enrollment is optional;
  provider-verified second-factor sessions are used for sensitive password
  changes. Mandatory administrator MFA across existing API/RLS surfaces is
  not enabled. Do not claim that enrolling alone secures every admin route.
- 017: authenticated password rotation with current-password verification and
  explicit global refresh-session revocation. Lost-password email recovery and
  lost-factor operator procedures still require separate verified rollout.
- 018: role-protected, paginated, read-only audit feed using existing audit RLS.
  Only event time, resource, operation, actor reference and cursor are selected.
  It covers previously instrumented mutations, not all security events.
- 019: disaster recovery checklist and existing synthetic recovery tests.
  Production backup schedules, encrypted Storage copies and real restore
  drills are not provisioned or verified.
- 020: bounded parallel, non-cached private health probes, no duplicate factor
  probe, paginated audit output. No application-wide performance claim.
- 021: private dependency evidence with current sample time and latency.
  This is on-demand, not continuous availability monitoring or alerting.
- 022: existing database-backed administrator checks protect every new page
  and mutation. No new granular permission grants or delegation are enabled.
- 023: operational documentation and link to institutional policy CMS.
- 024: responsive operations UI, keyboard-accessible native controls and
  explicit labels. Full accessibility conformance needs testing.
- 025: private operational dashboard distinguishes sampled facts from
  institutional launch prerequisites.

## Rollout prerequisites

Test using dedicated non-production administrator accounts before enabling
MFA enforcement, including enrollment, challenge, expired codes, failed
provider responses, password changes and session renewal. Confirm current Auth
TOTP enrollment and verification settings, rate limits and secure password
change policy. Do not log secrets or TOTP codes. Setup keys are displayed once
to the authenticated owner. Users can add a second authenticator after
verifying the first. Do not remove verified factors without a recovery policy.

Before mandatory MFA: inventory all server actions, role queries, database
policies, storage access and security-definer RPCs. Add restrictive assurance
checks using validated provider JWT claims at each relevant boundary; preserve
a tested enrollment and challenge route without privilege escalation. Test
direct API denial at AAL1, AAL2 success and rollback. Never enable the policy
only on a navigation link or claim an unverified JWT is authenticated.

Account recovery: confirm identity through approved institutional channels.
Configure and test provider email recovery templates and allowed callbacks in
a non-production project first. Do not add a custom reset-token bypass or
promise recovery codes unsupported by the provider. Global logout revokes
refresh sessions; issued access tokens may remain usable until expiry.

See [runtime recovery](RUNTIME-OPERATIONS-011-015.md), [quality gates](QUALITY-GATES.md)
and [SQL Studio](../sql-terminal.md). Production backup retention, independent
restore, permission matrix approval, continuous alerts and launch acceptance
remain separate workstreams.

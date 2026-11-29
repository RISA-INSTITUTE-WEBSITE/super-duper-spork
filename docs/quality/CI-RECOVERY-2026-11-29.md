# CI recovery — RISA-001 through RISA-004

Date: 29 November 2026. Baseline: `4e13ae713e126c21dc14f42fb4e4f8470bf8cab2`.

## Changes

- RISA-001: Remove the duplicated workflow tail and restore the full IaC conditional.
- RISA-002: Validate every GitHub Actions workflow using versioned actionlint with its shell analysis, both independently and within the required website gate. The independent check can report malformed website YAML even when the website workflow cannot start.
- RISA-003: Preserve all existing required jobs, conditional extended checks, coverage thresholds, and the required gate name. Add workflow validation as an explicit required dependency.
- RISA-004: Remove the blanket non-blocking dependency audit exception. High and critical npm audit findings now fail the security job; the licence gate is unchanged.

## Dependency evidence and remaining risk

Issue #4 is closed, but the baseline lockfile contains development-only picomatch 2.3.2 and three copies of 4.0.7. The GitHub advisory is now withdrawn, whereas NVD continues to describe CVE-2026-112366 and npm lists 4.0.7 as the latest version at review time. These conflicting records do not establish that a patch was installed.

- https://github.com/advisories/GHSA-fc5q-39xc-vjpf
- https://nvd.nist.gov/vuln/detail/cve-2026-112366
- https://www.npmjs.com/package/picomatch?activeTab=versions

No lockfile changes, forced overrides, advisory ignores, or severity reductions are made here. Keep the discrepancy under review; do not interpret a clean npm audit as independent confirmation of a patch.

## Acceptance

Before merge, verify the independent workflow check and the full website CI. Run the dependency audit, licence audit, unit coverage, build, HTTP/browser tests, and applicable extended checks. Record any failures as new remediation work. Branch protection is a separate owner-side action (RISA-005).

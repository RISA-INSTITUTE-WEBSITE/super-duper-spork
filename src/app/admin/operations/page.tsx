import type { Metadata } from "next";
import Link from "next/link";

import { requireAdminSession } from "@/lib/risa-staff-session";
import { listRisaAuthFactors, type RisaAuthFactor } from "@/lib/student-auth-api";
import {
  readAdminAudit,
  readOperationalEvidence,
  verifiedTokenAssurance,
  type AssuranceLevel,
} from "@/lib/risa-operational-readiness";
import { RisaAuthenticatorEnrollment } from "@/components/risa-authenticator-enrollment";
import {
  completeAuthenticator,
  removePendingAuthenticator,
  rotateAdminPassword,
  signOutAllAdminSessions,
} from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "RISA Operations",
  robots: { index: false, follow: false },
};

function Evidence({ label, ready }: { label: string; ready: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <p className="text-xs font-semibold text-slate-600">{label}</p>
      <p className="mt-1 font-bold text-slate-900">
        {ready ? "Responding" : "Unavailable"}
      </p>
    </div>
  );
}

function ReadinessChecklist() {
  return (
    <section
      aria-labelledby="readiness"
      className="space-y-3 rounded-2xl border border-slate-200 p-5"
    >
      <h2 id="readiness" className="text-xl font-bold">
        Institutional launch checklist
      </h2>
      <p className="text-sm text-slate-600">
        These items require independent evidence; they do not become green merely because
        the website responds.
      </p>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        <li>
          Verify administrator MFA enrollment and recovery, then review API and
          database-wide enforcement.
        </li>
        <li>
          Verify production database and private file backup retention; rehearse restore
          in isolation.
        </li>
        <li>
          Approve academic policies, staff permissions and qualification requirements.
        </li>
        <li>
          Complete authenticated browser acceptance and mobile accessibility checks.
        </li>
        <li>
          Confirm runtime snapshot renewal, provider spending limits and incident alert
          delivery.
        </li>
      </ul>
    </section>
  );
}

function IdentitySecurity({
  assurance,
  factors,
}: {
  assurance: AssuranceLevel;
  factors: RisaAuthFactor[] | null;
}) {
  const verified =
    factors?.filter((item) => item.type === "totp" && item.status === "verified") ?? [];
  const canEnroll =
    factors !== null &&
    (!factors.some((factor) => factor.status === "verified") || assurance === "aal2");
  return (
    <section
      aria-labelledby="identity-security"
      className="space-y-4 rounded-2xl border border-slate-200 p-5"
    >
      <h2 id="identity-security" className="text-xl font-bold">
        Administrator identity security
      </h2>
      <p>
        Session assurance: <strong>{assurance}</strong> · Verified factors:{" "}
        {factors?.filter((factor) => factor.status === "verified").length ?? "Unknown"}
      </p>
      <p className="text-sm text-slate-600">
        Authenticator enrollment and verification are available here. Mandatory MFA across
        all administrator APIs and database policies is not enabled yet.
      </p>
      {verified.length > 0 && (
        <form action={completeAuthenticator} className="space-y-3">
          <label className="block text-sm">
            Verified authenticator
            <select
              name="factor"
              required
              className="mt-1 block w-full rounded border border-slate-300 p-3"
            >
              {verified.map((factor) => (
                <option value={factor.id} key={factor.id}>
                  {factor.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Six-digit authenticator code
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              pattern="[0-9]{6}"
              maxLength={6}
              className="mt-1 block w-full rounded border border-slate-300 p-3"
            />
          </label>
          <button
            type="submit"
            className="min-h-11 rounded-lg bg-[#286518] px-4 py-2 font-semibold text-white"
          >
            Verify session
          </button>
        </form>
      )}
      {canEnroll && <RisaAuthenticatorEnrollment />}
      {factors
        ?.filter((factor) => factor.status === "unverified")
        .map((factor) => (
          <form key={factor.id} action={removePendingAuthenticator}>
            <input type="hidden" name="factor" value={factor.id} />
            <button className="min-h-11 underline text-sm" type="submit">
              Remove unfinished authenticator {factor.name}
            </button>
          </form>
        ))}
      <details className="border-t border-slate-200 pt-4">
        <summary className="font-semibold">Change password</summary>
        <p className="text-sm mt-2">
          Use at least 12 characters. A verified authenticator is required if one is
          enrolled. After changing your password, sign in again.
        </p>
        <form action={rotateAdminPassword} className="space-y-3 mt-3">
          <label className="block text-sm">
            Current password
            <input
              name="current"
              type="password"
              required
              autoComplete="current-password"
              maxLength={256}
              className="block w-full rounded border border-slate-300 p-3"
            />
          </label>
          <label className="block text-sm">
            New password
            <input
              name="password"
              type="password"
              required
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              className="block w-full rounded border border-slate-300 p-3"
            />
          </label>
          <label className="block text-sm">
            Confirm new password
            <input
              name="confirmPassword"
              type="password"
              required
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              className="block w-full rounded border border-slate-300 p-3"
            />
          </label>
          <button
            type="submit"
            className="min-h-11 rounded-lg bg-[#286518] px-4 py-2 text-white font-semibold"
          >
            Change password
          </button>
        </form>
      </details>
      <p className="text-sm text-slate-600">
        Keep a second authenticator in a secure location. Lost factors require identity
        verification by the authorized account operator. Never share passwords or
        authenticator secrets.
      </p>
      <form
        action={signOutAllAdminSessions}
        className="space-y-2 border-t border-slate-200 pt-4"
      >
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" required name="confirm" className="mt-1" /> Revoke all
          refresh sessions and sign out here. Existing access tokens may remain valid
          until expiry.
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-800"
        >
          Sign out all devices
        </button>
      </form>
    </section>
  );
}

export default async function OperationsPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string; error?: string; status?: string }>;
}) {
  const { token, identity } = await requireAdminSession();
  const query = await searchParams;
  const [evidence, factors, audit] = await Promise.all([
    readOperationalEvidence(token),
    listRisaAuthFactors(token),
    readAdminAudit(token, query.before),
  ]);
  const assurance = verifiedTokenAssurance(token, identity.id);
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8"
    >
      <header className="rounded-2xl bg-[#102b1a] p-6 text-white">
        <p className="text-xs font-bold uppercase tracking-widest text-[#b5ec9f]">
          Institutional operations
        </p>
        <h1 className="mt-2 text-3xl font-bold">Security and readiness</h1>
        <p className="mt-2 text-sm text-green-100">
          Private administrator workspace · current session evidence
        </p>
      </header>
      {query.error && (
        <p role="alert" className="rounded-lg border border-red-300 p-3 text-red-800">
          The security operation could not be completed. Verify your input or provider
          configuration and retry.
        </p>
      )}
      {query.status === "verified" && assurance === "aal2" && (
        <p role="status" className="rounded-lg border border-green-300 p-3">
          Authenticator verified. Your current session was upgraded.
        </p>
      )}
      <section aria-labelledby="dependency" className="space-y-3">
        <h2 id="dependency" className="text-xl font-bold">
          Private dependency checks
        </h2>
        <p className="text-sm text-slate-600">
          Sampled {evidence.sampledAt} · {evidence.elapsedMs} ms for parallel probes. Not
          uptime monitoring.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Evidence label="Authentication" ready={factors !== null} />
          <Evidence label="Audit data API" ready={evidence.audit} />
          <Evidence label="Course catalogue API" ready={evidence.catalogue} />
        </div>
        <Link
          href="/admin/operations"
          className="inline-flex min-h-11 items-center underline"
        >
          Reload operations
        </Link>
      </section>
      <IdentitySecurity assurance={assurance} factors={factors} />
      <section aria-labelledby="audit" className="space-y-3">
        <h2 id="audit" className="text-xl font-bold">
          Administrative audit events
        </h2>
        <p className="text-sm text-slate-600">
          Latest 50 recorded mutations; excludes resource payloads and learner
          identifiers. Selected operations only.
        </p>
        {audit ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Administrative mutation history</caption>
              <thead className="bg-slate-100">
                <tr>
                  <th scope="col" className="p-3">
                    Time (UTC)
                  </th>
                  <th scope="col" className="p-3">
                    Resource
                  </th>
                  <th scope="col" className="p-3">
                    Operation
                  </th>
                  <th scope="col" className="p-3">
                    Actor reference
                  </th>
                </tr>
              </thead>
              <tbody>
                {audit.events.map((event) => (
                  <tr key={event.id} className="border-t border-slate-200">
                    <td className="p-3 whitespace-nowrap">{event.occurred_at}</td>
                    <td className="p-3">{event.resource}</td>
                    <td className="p-3">{event.operation}</td>
                    <td className="p-3 font-mono">{event.actor_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {audit.events.length === 0 && (
              <p className="p-4">No recorded events on this page.</p>
            )}
          </div>
        ) : (
          <p role="status">Audit service unavailable.</p>
        )}
        <div className="flex flex-wrap gap-4">
          <Link href="/admin/operations#audit" className="underline">
            Newest events
          </Link>
          {audit?.next && (
            <Link
              href={"/admin/operations?before=" + audit.next + "#audit"}
              className="underline"
            >
              Older events
            </Link>
          )}
        </div>
      </section>
      <ReadinessChecklist />
      <section className="rounded-2xl border border-slate-200 p-5 space-y-2">
        <h2 className="text-xl font-bold">Operational documentation</h2>
        <p className="text-sm">
          Current role: administrator. Access requires verified identity and current
          database role membership. New granular permission assignments are not enabled.
        </p>
        <Link
          href="/admin/policies"
          className="inline-flex min-h-11 items-center underline"
        >
          Institutional policies
        </Link>
      </section>
    </main>
  );
}

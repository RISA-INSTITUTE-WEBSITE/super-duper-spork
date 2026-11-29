import Link from "next/link";
import { requireLearningSession } from "@/lib/risa-staff-session";
import {
  getPublishedResults,
  getReassessments,
  type PublishedResult,
  type Reassessment,
} from "@/lib/risa-assessment-results";
import { assessmentDate } from "@/lib/risa-assessments";
import { requestReassessmentAction } from "./actions";
import { getOwnAppeals } from "@/lib/risa-assessment-integrity";
import { StudentAppeal } from "./appeal-panel";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My academic results",
  robots: { index: false, follow: false },
};

function RequestStatus({ item }: { item: Reassessment }) {
  return (
    <section className="space-y-2 rounded-lg bg-slate-50 p-4">
      <h3 className="font-bold capitalize">Reassessment: {item.status}</h3>
      {item.decision_note && <p className="whitespace-pre-wrap">{item.decision_note}</p>}
      {item.opens_at && item.closes_at && (
        <p>
          Scheduled window: {assessmentDate(item.opens_at)} –{" "}
          {assessmentDate(item.closes_at)} SAST
        </p>
      )}
      <p className="text-sm">
        A scheduling approval does not change your existing result or open an additional
        online attempt.
      </p>
    </section>
  );
}

function ResultCard({
  item,
  request,
  available,
}: {
  item: PublishedResult;
  request?: Reassessment;
  available: boolean;
}) {
  return (
    <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-[#286518] font-semibold">
        Approved and published · {item.period}
      </p>
      <h2 className="text-xl font-bold">{item.plan_title}</h2>
      <p className="text-3xl font-bold">{item.final_mark}%</p>
      {item.amended_at && (
        <p>
          Amended result · original {item.original_final_mark}% · version {item.version}
        </p>
      )}
      <p className="text-sm">Released {assessmentDate(item.published_at)} SAST</p>
      {item.components.map((component) => (
        <div key={component.id} className="space-y-1">
          <p>
            {component.title} · {component.earned}/{component.possible} ·{" "}
            {component.contribution}/{component.weight} weighted points
          </p>
          <progress
            className="w-full accent-[#286518]"
            aria-label={component.title}
            value={component.earned ?? 0}
            max={Math.max(component.possible, 1)}
          />
        </div>
      ))}
      {request ? (
        <RequestStatus item={request} />
      ) : (
        available && (
          <form action={requestReassessmentAction} className="space-y-2">
            <input type="hidden" name="resultId" value={item.id} />
            <label className="block">
              Reason for supplementary assessment or reassessment
              <textarea
                required
                name="reason"
                maxLength={2000}
                rows={3}
                className="block w-full rounded-lg border border-slate-300 p-2"
              />
            </label>
            <p className="text-sm">
              Eligibility is determined by RISA staff; approval is not automatic.
            </p>
            <button className="rounded-lg bg-[#286518] px-4 py-2 font-bold text-white">
              Request reassessment
            </button>
          </form>
        )
      )}
    </article>
  );
}

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const { token, identity } = await requireLearningSession();
  const [results, requests, appeals, { result }] = await Promise.all([
    getPublishedResults(token, identity.id),
    getReassessments(token, { studentId: identity.id }),
    getOwnAppeals(token),
    searchParams,
  ]);
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-10"
    >
      <Link className="font-bold text-[#286518]" href="/students/dashboard">
        ← My learning
      </Link>
      <h1 className="text-3xl font-bold">My academic results</h1>
      <Link className="font-bold text-[#286518]" href="/students/results/transcript">
        Academic record and print →
      </Link>
      <p>Only independently approved and released results appear here.</p>
      {result && (
        <p role="status">
          {["saved", "appeal_saved"].includes(result)
            ? "Request recorded."
            : "Request not accepted. A request may already exist."}
        </p>
      )}
      {results === null && <p role="alert">Results temporarily unavailable.</p>}
      {requests === null && (
        <p role="alert">Reassessment requests temporarily unavailable.</p>
      )}
      {results?.length === 0 && <p>No results have been published yet.</p>}
      {results?.map((item) => (
        <section key={item.id} className="space-y-3">
          <ResultCard
            item={item}
            request={requests?.find((request) => request.result_id === item.id)}
            available={requests !== null}
          />
          <StudentAppeal
            item={item}
            appeal={appeals?.find((appeal) => appeal.result_id === item.id)}
            available={appeals !== null}
          />
        </section>
      ))}
    </main>
  );
}

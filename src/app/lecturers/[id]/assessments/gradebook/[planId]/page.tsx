import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import { getAssessmentPlans, assessmentDate } from "@/lib/risa-assessments";
import { isRisaAdministrator } from "@/lib/risa-admin-api";
import {
  getGradebook,
  getResultReview,
  getReassessments,
  validGradebookOffset,
  type Gradebook,
  type GradebookRow,
  type Reassessment,
  type ResultReview,
} from "@/lib/risa-assessment-results";
import { resultAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Academic gradebook",
  robots: { index: false, follow: false },
};
const panel = "space-y-3 rounded-xl border border-slate-200 bg-white p-5";
const field = "block w-full rounded-lg border border-slate-300 p-2";
const button = "rounded-lg bg-[#286518] px-4 py-2 font-bold text-white";
const link = "font-semibold text-[#286518] hover:underline";
type Context = { courseId: string; planId: string };

function Operation({
  ctx,
  operation,
  id,
  children,
  label,
}: {
  ctx: Context;
  operation: string;
  id: string;
  children?: ReactNode;
  label: string;
}) {
  return (
    <form action={resultAction} className="space-y-2">
      <input type="hidden" name="courseId" value={ctx.courseId} />
      <input type="hidden" name="planId" value={ctx.planId} />
      <input type="hidden" name="operation" value={operation} />
      <input type="hidden" name="recordId" value={id} />
      {children}
      <button className={button}>{label}</button>
    </form>
  );
}

function Analytics({ data }: { data: Gradebook }) {
  const a = data.analytics;
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Cohort analytics</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <p>
          Enrolled: <strong>{data.total}</strong>
        </p>
        <p>
          Fully marked: <strong>{a.fully_marked}</strong>
        </p>
        <p>
          Incomplete: <strong>{a.incomplete}</strong>
        </p>
        <p>
          Published: <strong>{a.published}</strong>
        </p>
        <p>
          Mean: <strong>{a.mean === null ? "—" : a.mean + "%"}</strong>
        </p>
        <p>
          Range:{" "}
          <strong>{a.minimum === null ? "—" : a.minimum + "–" + a.maximum + "%"}</strong>
        </p>
      </div>
      <h3 className="font-bold">Fully marked result distribution</h3>
      {["0–<25%", "25–<50%", "50–<75%", "75–100%"].map((label, i) => (
        <div
          key={label}
          className="grid grid-cols-[100px_1fr_40px] items-center gap-2 text-sm"
        >
          <span>{label}</span>
          <progress
            aria-label={label}
            className="w-full accent-[#286518]"
            value={a.bands[i] ?? 0}
            max={Math.max(a.fully_marked, 1)}
          />
          <span>{a.bands[i] ?? 0}</span>
        </div>
      ))}
      <p className="text-sm text-slate-600">
        All enrolled learners, not just this page. Incomplete marks are excluded from the
        mean and bands. Bands are descriptive, not official pass categories.
      </p>
    </section>
  );
}

function GradeRow({ ctx, row }: { ctx: Context; row: GradebookRow }) {
  return (
    <tr className="border-b border-slate-200 align-top">
      <td className="break-all p-3">{row.student_id}</td>
      <td className="p-3">{row.submissions}</td>
      <td className="p-3">{row.covered_weight}%</td>
      <td className="p-3">
        {row.final_mark === null ? "Incomplete" : row.final_mark + "%"}
      </td>
      <td className="p-3 capitalize">{row.status.replaceAll("_", " ")}</td>
      <td className="p-3">
        {row.review_id ? (
          <Link className={link} href={"?review=" + row.review_id}>
            Review details
          </Link>
        ) : (
          row.final_mark !== null && (
            <Operation
              ctx={ctx}
              operation="request"
              id={row.student_id}
              label="Send for moderation"
            />
          )
        )}
      </td>
    </tr>
  );
}

function ReviewPanel({
  ctx,
  review,
  admin,
  actor,
}: {
  ctx: Context;
  review: ResultReview;
  admin: boolean;
  actor: string;
}) {
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Moderation review</h2>
      <p className="break-all">Learner: {review.student_id}</p>
      <p className="capitalize">Status: {review.status}</p>
      <p>Snapshot: {review.snapshot.provisional_final}%</p>
      {review.snapshot.components.map((item) => (
        <p key={item.id}>
          {item.title}: {item.earned}/{item.possible} · weighted {item.contribution}/
          {item.weight}
        </p>
      ))}
      {review.review_note && (
        <p className="whitespace-pre-wrap">Moderator note: {review.review_note}</p>
      )}
      {admin && review.status === "pending" && review.proposed_by !== actor && (
        <Operation ctx={ctx} operation="review" id={review.id} label="Record moderation">
          <label className="block">
            Decision
            <select name="decision" className={field}>
              <option value="approved">Approve</option>
              <option value="returned">Return for correction</option>
            </select>
          </label>
          <label className="block">
            Moderation note
            <textarea name="note" required maxLength={2000} className={field} />
          </label>
        </Operation>
      )}
      {admin && review.status === "approved" && review.reviewed_by === actor && (
        <Operation
          ctx={ctx}
          operation="publish"
          id={review.id}
          label="Release approved result to learner"
        />
      )}
    </section>
  );
}

function ReassessmentPanel({
  ctx,
  items,
  admin,
}: {
  ctx: Context;
  items: Reassessment[] | null;
  admin: boolean;
}) {
  if (items === null) {
    return <p role="alert">Reassessment requests unavailable.</p>;
  }
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Supplementary and reassessment requests</h2>
      <p className="text-sm">
        Approval records a scheduled window only; it does not grant another attempt or
        change the published mark.
      </p>
      {items.length === 0 && <p>No requests.</p>}
      {items.map((item) => (
        <article
          key={item.id}
          className="space-y-2 rounded-lg border border-slate-200 p-3"
        >
          <p className="break-all font-semibold">
            {item.student_id} · {item.status}
          </p>
          <p className="whitespace-pre-wrap">{item.reason}</p>
          {item.decision_note && (
            <p className="whitespace-pre-wrap">{item.decision_note}</p>
          )}
          {item.opens_at && item.closes_at && (
            <p>
              {assessmentDate(item.opens_at)} – {assessmentDate(item.closes_at)} SAST
            </p>
          )}
          {admin && item.status === "pending" && (
            <Operation
              ctx={ctx}
              operation="reassessment"
              id={item.id}
              label="Record decision"
            >
              <label className="block">
                Decision
                <select name="decision" className={field}>
                  <option value="approved">Approve scheduling</option>
                  <option value="declined">Decline</option>
                </select>
              </label>
              <label className="block">
                Reason / arrangements
                <textarea required name="note" maxLength={2000} className={field} />
              </label>
              <label className="block">
                Opens (SAST; required for approval)
                <input name="opens" type="datetime-local" className={field} />
              </label>
              <label className="block">
                Closes (SAST; required for approval)
                <input name="closes" type="datetime-local" className={field} />
              </label>
            </Operation>
          )}
        </article>
      ))}
    </section>
  );
}

function GradebookTable({
  ctx,
  data,
  offset,
}: {
  ctx: Context;
  data: Gradebook;
  offset: number;
}) {
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Gradebook</h2>
      <p>
        Moderation requires complete marks and closed assessment windows. Learner IDs are
        used for privacy.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              {[
                "Learner ID",
                "Submissions",
                "Marked weighting",
                "Provisional mark",
                "Moderation",
                "Action",
              ].map((label) => (
                <th key={label} className="p-3">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <GradeRow key={row.student_id} ctx={ctx} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Showing {data.rows.length} learners; offset {offset} of {data.total}.
      </p>
      <nav className="flex gap-4">
        {offset > 0 && (
          <Link className={link} href={"?offset=" + Math.max(0, offset - 50)}>
            Previous page
          </Link>
        )}
        {offset + 50 < data.total && (
          <Link className={link} href={"?offset=" + (offset + 50)}>
            Next page
          </Link>
        )}
      </nav>
    </section>
  );
}

async function SelectedReview({
  ctx,
  token,
  reviewId,
  admin,
  actor,
}: {
  ctx: Context;
  token: string;
  reviewId: string;
  admin: boolean;
  actor: string;
}) {
  const records = await getResultReview(token, reviewId);
  const review = records?.[0];
  if (!review) {
    return <p role="alert">Review unavailable.</p>;
  }
  return <ReviewPanel ctx={ctx} review={review} admin={admin} actor={actor} />;
}

export default async function GradebookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; planId: string }>;
  searchParams: Promise<{ offset?: string; review?: string; result?: string }>;
}) {
  const { id, planId } = await params;
  const { token, identity } = await requireAssessmentStaff(id);
  const query = await searchParams;
  const requested = Number(query.offset ?? 0);
  const offset = validGradebookOffset(requested) ? requested : 0;
  const [plans, data, admin, requests] = await Promise.all([
    getAssessmentPlans(token, id),
    getGradebook(token, planId, offset),
    isRisaAdministrator(token, identity.id),
    getReassessments(token, { planId }),
  ]);
  const plan = plans?.find((item) => item.id === planId && item.status === "published");
  if (!plan) {
    notFound();
  }
  const ctx = { courseId: id, planId };
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-5 py-10"
    >
      <Link className={link} href={"/lecturers/" + id + "/assessments"}>
        ← Assessment centre
      </Link>
      <h1 className="text-3xl font-bold">{plan.title} — Gradebook</h1>
      <Link
        className={link}
        href={"/lecturers/" + id + "/assessments/gradebook/" + planId + "/appeals"}
      >
        Result appeals and amendments →
      </Link>
      <p className="text-sm">
        Gradebook statistics are based on original marking; approved amendments appear in
        the academic record and appeals workspace.
      </p>
      {query.result && (
        <p role="status">
          {query.result === "saved"
            ? "Operation recorded."
            : "Operation rejected. Check moderation independence, deadlines or completeness."}
        </p>
      )}
      {data === null ? (
        <p role="alert">Gradebook unavailable.</p>
      ) : (
        <>
          <Analytics data={data} />
          <GradebookTable ctx={ctx} data={data} offset={offset} />
        </>
      )}
      {query.review && (
        <SelectedReview
          ctx={ctx}
          token={token}
          reviewId={query.review}
          admin={admin}
          actor={identity.id}
        />
      )}
      <ReassessmentPanel ctx={ctx} items={requests} admin={admin} />
    </main>
  );
}

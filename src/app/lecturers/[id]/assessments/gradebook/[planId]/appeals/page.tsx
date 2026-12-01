import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import { getAssessmentPlans } from "@/lib/risa-assessments";
import { isRisaAdministrator } from "@/lib/risa-admin-api";
import {
  getStaffAppeals,
  getAppealResult,
  type StaffAppeal,
} from "@/lib/risa-assessment-integrity";
import { appealStaffAction } from "./actions";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Result appeals",
  robots: { index: false, follow: false },
};
const field = "block w-full rounded-lg border border-slate-300 p-2";
const button = "rounded-lg bg-[#286518] px-4 py-2 font-bold text-white";
type Context = { courseId: string; planId: string; admin: boolean; actor: string };

function AppealForm({
  ctx,
  item,
  operation,
  children,
  label,
}: {
  ctx: Context;
  item: StaffAppeal;
  operation: string;
  children: ReactNode;
  label: string;
}) {
  return (
    <form action={appealStaffAction} className="space-y-3">
      <input type="hidden" name="courseId" value={ctx.courseId} />
      <input type="hidden" name="planId" value={ctx.planId} />
      <input type="hidden" name="appealId" value={item.id} />
      <input type="hidden" name="operation" value={operation} />
      {children}
      <label className="block">
        Evidence / decision note
        <textarea name="note" required maxLength={2000} className={field} />
      </label>
      <button className={button}>{label}</button>
    </form>
  );
}

function DecisionForm({ ctx, item }: { ctx: Context; item: StaffAppeal }) {
  if (
    !ctx.admin ||
    item.proposed_by === ctx.actor ||
    !["pending", "proposed"].includes(item.status)
  ) {
    return null;
  }
  return (
    <AppealForm
      ctx={ctx}
      item={item}
      operation="decide"
      label="Record independent decision"
    >
      <label className="block">
        Decision
        <select name="decision" className={field}>
          <option value="dismiss">Dismiss appeal</option>
          {item.status === "proposed" && (
            <option value="approve">Approve correction and release amended result</option>
          )}
        </select>
      </label>
    </AppealForm>
  );
}

async function SelectedAppeal({
  ctx,
  item,
  token,
}: {
  ctx: Context;
  item: StaffAppeal;
  token: string;
}) {
  const result = (await getAppealResult(token, item.result_id))?.[0];
  const component = result?.components.find((c) => c.id === item.assessment_id);
  if (!result || !component) {
    return <p role="alert">Original result unavailable.</p>;
  }
  return (
    <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-xl font-bold">{component.title}</h2>
      <p className="break-all">
        Learner {item.student_id} · {item.status}
      </p>
      <p>
        Current component mark: {component.earned}/{component.possible} · weight{" "}
        {component.weight}%
      </p>
      <p className="whitespace-pre-wrap">{item.reason}</p>
      {item.proposal_note && (
        <p className="whitespace-pre-wrap">
          Proposed: {item.proposed_earned}/{component.possible} · {item.proposal_note}
        </p>
      )}
      {item.decision_note && (
        <p className="whitespace-pre-wrap">Decision: {item.decision_note}</p>
      )}
      {item.status === "pending" && (
        <AppealForm
          ctx={ctx}
          item={item}
          operation="propose"
          label="Propose component correction"
        >
          <label className="block">
            Corrected earned marks
            <input
              name="earned"
              required
              type="number"
              min={0}
              max={component.possible}
              step="0.01"
              className={field}
            />
          </label>
        </AppealForm>
      )}
      <DecisionForm ctx={ctx} item={item} />
    </article>
  );
}

function AppealOperationStatus({ result }: { result?: string }) {
  if (!result) {
    return null;
  }
  return (
    <p role="status">
      {result === "saved"
        ? "Operation recorded."
        : "Operation rejected. Check permissions and mark bounds."}
    </p>
  );
}

export default async function AppealsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; planId: string }>;
  searchParams: Promise<{ appeal?: string; result?: string }>;
}) {
  const { id, planId } = await params;
  const { token, identity } = await requireAssessmentStaff(id);
  const [plans, items, admin, query] = await Promise.all([
    getAssessmentPlans(token, id),
    getStaffAppeals(token, planId),
    isRisaAdministrator(token, identity.id),
    searchParams,
  ]);
  if (!plans?.some((plan) => plan.id === planId && plan.status === "published")) {
    notFound();
  }
  const ctx = { courseId: id, planId, admin, actor: identity.id };
  const selected = items?.find((item) => item.id === query.appeal);
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-10"
    >
      <Link
        className="font-bold text-[#286518]"
        href={"/lecturers/" + id + "/assessments/gradebook/" + planId}
      >
        ← Gradebook
      </Link>
      <h1 className="text-3xl font-bold">Academic appeals</h1>
      <p>
        Corrections create a new released version; original marks and results remain
        unchanged. An independent administrator must approve a proposal.
      </p>
      <AppealOperationStatus result={query.result} />
      {items === null && <p role="alert">Appeals unavailable.</p>}
      {items?.length === 0 && <p>No appeals.</p>}
      {items?.map((item) => (
        <Link
          key={item.id}
          className="block break-all font-bold text-[#286518]"
          href={"?appeal=" + item.id}
        >
          {item.student_id} · {item.status}
        </Link>
      ))}
      {selected && <SelectedAppeal ctx={ctx} item={selected} token={token} />}
    </main>
  );
}

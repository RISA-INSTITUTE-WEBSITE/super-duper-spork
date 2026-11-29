import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import {
  getAssessmentPlans,
  getAssessments,
  getAssessmentQuestions,
  getAssessmentSubmissions,
  getQuestionBank,
  type AssessmentQuestion,
  type BankQuestion,
  type AssessmentSubmission,
} from "@/lib/risa-assessments";
import {
  getMarkRules,
  getQuestionMarks,
  getProvisionalGrade,
  type MarkRule,
  type QuestionMark,
  type Grade,
} from "@/lib/risa-assessment-grading";
import {
  configureDurationAction,
  configureRuleAction,
  manualMarkAction,
} from "./actions";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Assessment marking",
  robots: { index: false, follow: false },
};
const panel = "space-y-3 rounded-xl border border-slate-200 bg-white p-5";
const field = "block w-full rounded-lg border border-slate-300 p-2";
const button = "rounded-lg bg-[#286518] px-4 py-2 font-bold text-white";
type Context = { courseId: string; assessmentId: string };

function ContextFields({ courseId, assessmentId }: Context) {
  return (
    <>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
    </>
  );
}

function RuleEditor({
  ctx,
  question,
  rule,
}: {
  ctx: Context;
  question: AssessmentQuestion;
  rule?: MarkRule;
}) {
  return (
    <form action={configureRuleAction} className={panel}>
      <ContextFields {...ctx} />
      <input type="hidden" name="questionId" value={question.id} />
      <h3 className="font-bold">
        Question {question.position} · {question.points} marks
      </h3>
      <p className="whitespace-pre-wrap">{question.prompt}</p>
      <label className="block">
        Marking method
        <select name="mode" defaultValue={rule?.mode ?? "manual"} className={field}>
          <option value="manual">Manual rubric</option>
          <option value="exact">Exact text or expected code output</option>
          <option value="numeric">Numerical tolerance</option>
        </select>
      </label>
      <label className="block">
        Private expected answer (objective modes only)
        <textarea
          name="expected"
          defaultValue={rule?.expected ?? ""}
          maxLength={8000}
          className={field}
        />
      </label>
      <label className="block">
        Absolute numerical tolerance
        <input
          name="tolerance"
          type="number"
          min="0"
          step="any"
          defaultValue={rule?.tolerance ?? 0}
          className={field}
        />
      </label>
      <label className="block">
        Manual rubric (JSON criterion: marks)
        <textarea
          name="rubric"
          defaultValue={JSON.stringify(rule?.rubric ?? {}, null, 2)}
          maxLength={8192}
          className={field}
        />
      </label>
      <p className="text-sm text-slate-600">
        Example: {JSON.stringify({ Method: 2, Result: 3 })}. Criteria must total the
        question marks; use an empty object for one overall score. Exact mode supports
        short/code; numerical mode supports numeric responses.
      </p>
      <button className={button}>Save marking rule</button>
    </form>
  );
}

function MarkQuestion({
  ctx,
  question,
  rule,
  mark,
  submission,
  bank,
}: {
  ctx: Context;
  question: AssessmentQuestion;
  rule?: MarkRule;
  mark?: QuestionMark;
  submission: AssessmentSubmission;
  bank?: BankQuestion;
}) {
  const rubric = Object.entries(rule?.rubric ?? {});
  return (
    <article className={panel}>
      <h3 className="font-bold">
        Question {question.position} · {question.points} marks · {question.kind}
      </h3>
      <p className="whitespace-pre-wrap">{question.prompt}</p>
      <pre className="whitespace-pre-wrap break-words rounded bg-slate-50 p-3">
        {submission.answers[question.id]}
      </pre>
      <p className="whitespace-pre-wrap text-sm">
        Private marking guidance: {bank?.marking_guidance || "None supplied"}
      </p>
      {mark ? (
        <p className="font-semibold">
          Recorded: {mark.awarded}/{question.points} ({mark.method}) · {mark.feedback}
        </p>
      ) : (
        <form action={manualMarkAction} className="space-y-2">
          <ContextFields {...ctx} />
          <input type="hidden" name="submissionId" value={submission.id} />
          <input type="hidden" name="questionId" value={question.id} />
          {(rubric.length ? rubric : [["Overall", question.points] as const]).map(
            ([name, max]) => (
              <label key={name} className="block">
                {name} / {max}
                <input
                  type="number"
                  name={"criterion_" + name}
                  min={0}
                  max={max}
                  step="0.01"
                  required
                  className={field}
                />
              </label>
            ),
          )}
          <label className="block">
            Feedback
            <textarea name="feedback" maxLength={4000} className={field} />
          </label>
          <button className={button}>Record provisional mark</button>
        </form>
      )}
    </article>
  );
}

function GradeSummary({ grade }: { grade: Grade | null }) {
  if (!grade) {
    return <p>Provisional grade unavailable.</p>;
  }
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Provisional weighted result</h2>
      <p>Completed assessment weighting: {grade.covered_weight}%</p>
      {grade.components.map((item) => (
        <p key={item.id}>
          {item.title}: {item.marked}/{item.questions} questions marked ·{" "}
          {item.contribution ?? "Pending"}/{item.weight} weighted points
        </p>
      ))}
      <p className="font-bold">
        Final weighted mark:{" "}
        {grade.provisional_final === null ? "Incomplete" : grade.provisional_final + "%"}
      </p>
      <p className="text-sm">
        Staff-only calculation; not an approved or published academic result.
      </p>
    </section>
  );
}

async function MarkingWorkspace({
  ctx,
  token,
  questions,
  bank,
  rules,
  submission,
  planId,
}: {
  ctx: Context;
  token: string;
  questions: AssessmentQuestion[];
  bank: BankQuestion[];
  rules: MarkRule[];
  submission: AssessmentSubmission;
  planId: string;
}) {
  const [marks, grade] = await Promise.all([
    getQuestionMarks(token, submission.id),
    getProvisionalGrade(token, planId, submission.student_id),
  ]);
  if (marks === null) {
    return <p role="alert">Mark records unavailable.</p>;
  }
  return (
    <>
      <h2 className="text-xl font-bold break-all">Learner {submission.student_id}</h2>
      <GradeSummary grade={grade} />
      {questions.map((question) => (
        <MarkQuestion
          key={question.id}
          ctx={ctx}
          question={question}
          submission={submission}
          rule={rules.find((item) => item.question_id === question.id)}
          mark={marks.find((item) => item.question_id === question.id)}
          bank={bank.find((item) => item.id === question.bank_id)}
        />
      ))}
    </>
  );
}

function GradingContent({
  ctx,
  token,
  questions,
  bank,
  rules,
  submissions,
  draft,
  duration,
  submissionId,
  planId,
}: {
  ctx: Context;
  token: string;
  questions: AssessmentQuestion[] | null;
  bank: BankQuestion[] | null;
  rules: MarkRule[] | null;
  submissions: AssessmentSubmission[] | null;
  draft: boolean;
  duration: number | null;
  submissionId?: string;
  planId: string;
}) {
  if (questions === null || bank === null || rules === null || submissions === null) {
    return <p role="alert">Assessment data unavailable.</p>;
  }
  const selected = submissions.find((s) => s.id === submissionId);
  return draft ? (
    <>
      <form action={configureDurationAction} className={panel}>
        <ContextFields {...ctx} />
        <label className="block">
          Duration in minutes (blank = untimed)
          <input
            name="minutes"
            type="number"
            min={1}
            max={360}
            defaultValue={duration ?? ""}
            className={field}
          />
        </label>
        <button className={button}>Save duration</button>
      </form>
      {questions.map((question) => (
        <RuleEditor
          key={question.id}
          ctx={ctx}
          question={question}
          rule={rules.find((item) => item.question_id === question.id)}
        />
      ))}
    </>
  ) : (
    <>
      <h2 className="text-xl font-bold">Select submission</h2>
      {submissions.map((s) => (
        <Link
          key={s.id}
          className="block break-all font-semibold text-[#286518]"
          href={"?submission=" + s.id}
        >
          {s.student_id} · {s.submitted_at}
        </Link>
      ))}
      {selected && (
        <MarkingWorkspace
          ctx={ctx}
          token={token}
          questions={questions}
          bank={bank}
          rules={rules}
          submission={selected}
          planId={planId}
        />
      )}
    </>
  );
}

export default async function GradingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; assessmentId: string }>;
  searchParams: Promise<{ submission?: string; result?: string }>;
}) {
  const { id, assessmentId } = await params;
  const { token } = await requireAssessmentStaff(id);
  const [plans, assessments, questions, bank, submissions, query] = await Promise.all([
    getAssessmentPlans(token, id),
    getAssessments(token, id),
    getAssessmentQuestions(token, assessmentId),
    getQuestionBank(token, id),
    getAssessmentSubmissions(token, assessmentId),
    searchParams,
  ]);
  const assessment = assessments?.find((item) => item.id === assessmentId);
  const plan = plans?.find((item) => item.id === assessment?.plan_id);
  if (!assessment || !plan) {
    notFound();
  }
  const ctx = { courseId: id, assessmentId };
  const rules =
    questions === null
      ? null
      : await getMarkRules(
          token,
          id,
          questions.map((q) => q.id),
        );
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-10"
    >
      <Link
        className="font-bold text-[#286518]"
        href={"/lecturers/" + id + "/assessments/" + assessmentId}
      >
        ← Assessment builder
      </Link>
      <h1 className="text-3xl font-bold">{assessment.title} — marking</h1>
      {query.result && (
        <p role="status">
          {query.result === "saved"
            ? "Saved."
            : "Operation rejected. Check rubric, permissions or frozen publication status."}
        </p>
      )}
      <GradingContent
        ctx={ctx}
        token={token}
        questions={questions}
        bank={bank}
        rules={rules}
        submissions={submissions}
        draft={plan.status === "draft"}
        duration={assessment.duration_minutes}
        submissionId={query.submission}
        planId={plan.id}
      />
    </main>
  );
}

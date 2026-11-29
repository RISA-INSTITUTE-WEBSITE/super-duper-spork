import Link from "next/link";
import { notFound } from "next/navigation";
import { getAttempt, type Attempt } from "@/lib/risa-assessment-grading";
import { AssessmentCountdown } from "@/components/assessment-countdown";
import { submitAssessmentAction, startAssessmentAction } from "../actions";
import { requireAssessmentLearner } from "@/lib/risa-assessment-access";
import {
  assessmentDate,
  assessmentWindow,
  getAssessmentPlans,
  getAssessments,
  getAssessmentQuestions,
  getAssessmentSubmissions,
  type AssessmentQuestion,
  type AssessmentSubmission,
} from "@/lib/risa-assessments";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Assessment submission",
  robots: { index: false, follow: false },
};

function SubmissionContent({
  courseId,
  assessmentId,
  questions,
  submitted,
  open,
}: {
  courseId: string;
  assessmentId: string;
  questions: AssessmentQuestion[];
  submitted?: AssessmentSubmission;
  open: boolean;
}) {
  if (submitted) {
    return (
      <section className="space-y-3">
        <p role="status" className="font-bold text-[#286518]">
          Submitted at {assessmentDate(submitted.submitted_at)} SAST. Your answers are
          recorded.
        </p>
        <p className="text-sm break-all">Receipt: {submitted.id}</p>
        {submitted.integrity_digest && (
          <p className="text-xs break-all">
            Integrity fingerprint: {submitted.integrity_digest}
          </p>
        )}
        <p className="text-sm">
          {submitted.integrity_attested
            ? "Declaration recorded."
            : "No declaration recorded for this legacy submission."}
        </p>
        {questions.map((question) => (
          <article
            key={question.id}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <p className="font-semibold">Question {question.position}</p>
            <p className="whitespace-pre-wrap">{question.prompt}</p>
            <p className="mt-2 whitespace-pre-wrap break-words text-slate-600">
              {submitted.answers[question.id]}
            </p>
          </article>
        ))}
      </section>
    );
  }
  if (!open) {
    return <p role="status">The assessment is not open for submission.</p>;
  }
  if (!questions.length) {
    return <p role="alert">Questions unavailable.</p>;
  }
  return (
    <form action={submitAssessmentAction} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      {questions.map((question) => (
        <label
          key={question.id}
          className="block rounded-xl border border-slate-200 bg-white p-5"
        >
          <span className="block font-bold">
            Question {question.position} · {question.points} marks · {question.kind}
          </span>
          <span className="mt-2 block whitespace-pre-wrap">{question.prompt}</span>
          <textarea
            name={"answer_" + question.id}
            required
            maxLength={8000}
            rows={5}
            className="mt-3 w-full rounded-lg border border-slate-300 p-3"
          />
        </label>
      ))}
      <p className="text-sm text-slate-600">
        One final submission only. Answer all questions before the deadline. Keep a local
        copy until submission is confirmed.
      </p>
      <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <input type="checkbox" name="integrity" value="confirmed" required />
        <span>
          I confirm these answers are my own work and I followed the assessment
          instructions.
        </span>
      </label>
      <button className="rounded-xl bg-[#286518] px-5 py-3 font-bold text-white">
        Submit final answers
      </button>
    </form>
  );
}

function AttemptStart({
  courseId,
  assessmentId,
  duration,
}: {
  courseId: string;
  assessmentId: string;
  duration: number;
}) {
  return (
    <form action={startAssessmentAction} className="space-y-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <p>
        Time limit: {duration} minutes or until the assessment closes, whichever comes
        first. Starting cannot be undone.
      </p>
      <button className="rounded-xl bg-[#286518] px-5 py-3 font-bold text-white">
        Start timed assessment
      </button>
    </form>
  );
}

function TimedSubmission({
  courseId,
  assessmentId,
  questions,
  submitted,
  open,
  duration,
  attempts,
}: {
  courseId: string;
  assessmentId: string;
  questions: AssessmentQuestion[];
  submitted?: AssessmentSubmission;
  open: boolean;
  duration: number | null;
  attempts: Attempt[] | null;
}) {
  const props = { courseId, assessmentId, questions, submitted };
  if (!duration || submitted) {
    return <SubmissionContent {...props} open={open} />;
  }
  if (attempts === null) {
    return <p role="alert">Attempt service unavailable.</p>;
  }
  const attempt = attempts[0];
  if (!open) {
    return <SubmissionContent {...props} open={false} />;
  }
  if (!attempt) {
    return (
      <AttemptStart courseId={courseId} assessmentId={assessmentId} duration={duration} />
    );
  }
  const available =
    assessmentWindow({ opens_at: attempt.started_at, closes_at: attempt.deadline }) ===
    "open";
  return (
    <>
      {available && <AssessmentCountdown deadline={attempt.deadline} />}
      <SubmissionContent {...props} open={available} />
    </>
  );
}

export default async function StudentAssessment({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; assessmentId: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const { id, assessmentId } = await params;
  const { token, identity } = await requireAssessmentLearner(id);
  const [plans, assessments, questions, submissions, attempts, { result }] =
    await Promise.all([
      getAssessmentPlans(token, id),
      getAssessments(token, id),
      getAssessmentQuestions(token, assessmentId),
      getAssessmentSubmissions(token, assessmentId, identity.id),
      getAttempt(token, assessmentId, identity.id),
      searchParams,
    ]);
  const assessment = assessments?.find((item) => item.id === assessmentId);
  if (
    !assessment ||
    !plans?.some((plan) => plan.id === assessment.plan_id && plan.status === "published")
  ) {
    notFound();
  }
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-10"
    >
      <Link
        className="font-bold text-[#286518]"
        href={"/students/courses/" + id + "/assessments"}
      >
        ← Module assessments
      </Link>
      <h1 className="text-3xl font-bold">{assessment.title}</h1>
      <p className="capitalize">
        {assessment.kind} · {assessment.weight}% · closes{" "}
        {assessmentDate(assessment.closes_at)} SAST
      </p>
      <p className="whitespace-pre-wrap">{assessment.instructions}</p>
      {result === "failed" && (
        <p role="alert">
          Submission was not accepted. Check the deadline, your answers and whether you
          already submitted.
        </p>
      )}
      {questions === null || submissions === null ? (
        <p role="alert">Assessment service unavailable.</p>
      ) : (
        <TimedSubmission
          duration={assessment.duration_minutes}
          attempts={attempts}
          courseId={id}
          assessmentId={assessmentId}
          questions={questions}
          submitted={submissions[0]}
          open={assessmentWindow(assessment) === "open"}
        />
      )}
    </main>
  );
}

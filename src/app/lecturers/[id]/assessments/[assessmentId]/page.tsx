import Link from "next/link";
import { notFound } from "next/navigation";
import { authorAssessmentAction } from "../actions";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import {
  getAssessmentPlans,
  getAssessments,
  getQuestionBank,
  getAssessmentQuestions,
  getAssessmentSubmissions,
} from "@/lib/risa-assessments";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Assessment builder",
  robots: { index: false, follow: false },
};

function OperationFields({
  courseId,
  planId,
  assessmentId,
  operation,
}: {
  courseId: string;
  planId: string;
  assessmentId: string;
  operation: string;
}) {
  return (
    <>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="plan_id" value={planId} />
      <input type="hidden" name="assessment_id" value={assessmentId} />
      <input type="hidden" name="operation" value={operation} />
    </>
  );
}

export default async function AssessmentBuilder({
  params,
}: {
  params: Promise<{ id: string; assessmentId: string }>;
}) {
  const { id, assessmentId } = await params;
  const { token } = await requireAssessmentStaff(id);
  const [plans, assessments, bank, questions, submissions] = await Promise.all([
    getAssessmentPlans(token, id),
    getAssessments(token, id),
    getQuestionBank(token, id),
    getAssessmentQuestions(token, assessmentId),
    getAssessmentSubmissions(token, assessmentId),
  ]);
  const assessment = assessments?.find((item) => item.id === assessmentId);
  const plan = plans?.find((item) => item.id === assessment?.plan_id);
  if (!assessment || !plan) {
    notFound();
  }
  const ids = { courseId: id, planId: plan.id, assessmentId };
  const draft = plan.status === "draft";
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-10"
    >
      <Link
        className="font-bold text-[#286518]"
        href={"/lecturers/" + id + "/assessments"}
      >
        ← Assessment centre
      </Link>
      <h1 className="text-3xl font-bold">{assessment.title}</h1>
      <Link
        className="font-bold text-[#286518]"
        href={"/lecturers/" + id + "/assessments/" + assessmentId + "/grading"}
      >
        Timing, rubrics and marking →
      </Link>
      <p>
        {assessment.weight}% weighting · {plan.status}
      </p>
      {questions === null || bank === null || submissions === null ? (
        <p role="alert">Assessment details unavailable.</p>
      ) : (
        <>
          <h2 className="text-xl font-bold">Questions ({questions.length})</h2>
          {questions.map((question) => (
            <article
              key={question.id}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4"
            >
              <p className="font-semibold">
                Question {question.position} · {question.points} marks
              </p>
              <p className="whitespace-pre-wrap">{question.prompt}</p>
              {draft && (
                <form action={authorAssessmentAction}>
                  <OperationFields {...ids} operation="remove_question" />
                  <input type="hidden" name="question_id" value={question.id} />
                  <button className="font-semibold text-red-700">Remove question</button>
                </form>
              )}
            </article>
          ))}
          {draft && (
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-xl font-bold">Add from question bank</h2>
              <form action={authorAssessmentAction} className="space-y-3">
                <OperationFields {...ids} operation="attach_question" />
                <label className="block">
                  Saved question
                  <select
                    required
                    name="bank_id"
                    className="block w-full rounded-lg border border-slate-300 p-2"
                  >
                    <option value="">Choose a question</option>
                    {bank
                      .filter(
                        (item) =>
                          !questions.some((question) => question.bank_id === item.id),
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.topic}: {item.prompt.slice(0, 100)} ({item.points} marks)
                        </option>
                      ))}
                  </select>
                </label>
                <button className="rounded-lg bg-[#286518] px-4 py-2 font-bold text-white">
                  Attach question
                </button>
              </form>
              <form action={authorAssessmentAction}>
                <OperationFields {...ids} operation="remove_assessment" />
                <button className="font-semibold text-red-700">
                  Delete draft assessment
                </button>
              </form>
            </section>
          )}
          <h2 className="text-xl font-bold">
            Recent submissions ({submissions.length}, up to 100)
          </h2>
          {submissions.map((submission) => (
            <details
              key={submission.id}
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <summary className="break-all font-semibold">
                Learner {submission.student_id} · {submission.submitted_at}
              </summary>
              {questions.map((question) => (
                <div key={question.id} className="mt-3">
                  <p className="font-semibold">Question {question.position}</p>
                  <p className="whitespace-pre-wrap break-words">
                    {submission.answers[question.id]}
                  </p>
                </div>
              ))}
            </details>
          ))}
        </>
      )}
    </main>
  );
}

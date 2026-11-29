import Link from "next/link";
import { requireAssessmentLearner } from "@/lib/risa-assessment-access";
import {
  getAssessmentPlans,
  getAssessments,
  assessmentWindow,
  assessmentDate,
  type Assessment,
} from "@/lib/risa-assessments";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Module assessments",
  robots: { index: false, follow: false },
};

function AssessmentCard({ courseId, item }: { courseId: string; item: Assessment }) {
  return (
    <article className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold capitalize text-[#286518]">
        {assessmentWindow(item)} · {item.kind} · {item.weight}%
      </p>
      <h3 className="text-lg font-bold">{item.title}</h3>
      <p className="text-sm">
        Opens {assessmentDate(item.opens_at)} · closes {assessmentDate(item.closes_at)}{" "}
        (SAST)
      </p>
      <Link
        className="font-bold text-[#286518]"
        href={"/students/courses/" + courseId + "/assessments/" + item.id}
      >
        View assessment →
      </Link>
    </article>
  );
}

export default async function ModuleAssessments({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { token } = await requireAssessmentLearner(id);
  const [plans, assessments] = await Promise.all([
    getAssessmentPlans(token, id),
    getAssessments(token, id),
  ]);
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-10"
    >
      <Link className="font-bold text-[#286518]" href={"/students/courses/" + id}>
        ← Module
      </Link>
      <h1 className="text-3xl font-bold">Module assessments</h1>
      <Link className="font-bold text-[#286518]" href="/students/results">
        My academic results →
      </Link>
      {plans === null || assessments === null ? (
        <p role="alert">Assessments unavailable.</p>
      ) : (
        plans
          .filter((plan) => plan.status === "published")
          .map((plan) => (
            <section key={plan.id} className="space-y-3">
              <h2 className="text-xl font-bold">
                {plan.title} · {plan.period}
              </h2>
              {assessments
                .filter((item) => item.plan_id === plan.id)
                .map((item) => (
                  <AssessmentCard key={item.id} courseId={id} item={item} />
                ))}
            </section>
          ))
      )}
      {plans?.filter((plan) => plan.status === "published").length === 0 && (
        <p>No published assessment plans yet.</p>
      )}
    </main>
  );
}

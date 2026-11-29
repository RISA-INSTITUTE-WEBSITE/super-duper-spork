import Link from "next/link";
import { authorAssessmentAction } from "./actions";
import { requireAssessmentStaff } from "@/lib/risa-assessment-access";
import {
  assessmentKinds,
  questionKinds,
  difficulties,
  getAssessmentPlans,
  getAssessments,
  getQuestionBank,
  totalWeight,
  assessmentDate,
  type Assessment,
  type AssessmentPlan,
  type BankQuestion,
} from "@/lib/risa-assessments";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Assessment centre",
  robots: { index: false, follow: false },
};

const panel = "space-y-4 rounded-xl border border-slate-200 bg-white p-5";
const field = "mt-1 w-full rounded-lg border border-slate-300 p-2";
const button = "rounded-lg bg-[#286518] px-4 py-2 font-semibold text-white";
const link = "font-semibold text-[#286518] hover:underline";

function AuthorForm({
  courseId,
  operation,
  ids = {},
  children,
  label,
}: {
  courseId: string;
  operation: string;
  ids?: Record<string, string>;
  children?: ReactNode;
  label: string;
}) {
  return (
    <form action={authorAssessmentAction} className="space-y-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="operation" value={operation} />
      {Object.entries(ids).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      {children}
      <button className={button}>{label}</button>
    </form>
  );
}

function TextField({
  name,
  label,
  maxLength = 120,
  required = true,
}: {
  name: string;
  label: string;
  maxLength?: number;
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input className={field} name={name} required={required} maxLength={maxLength} />
    </label>
  );
}

function TextArea({
  name,
  label,
  maxLength,
  required = false,
}: {
  name: string;
  label: string;
  maxLength: number;
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <textarea
        className={field}
        name={name}
        rows={4}
        required={required}
        maxLength={maxLength}
      />
    </label>
  );
}

function SelectField({
  name,
  label,
  values,
}: {
  name: string;
  label: string;
  values: readonly string[];
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <select className={field} name={name}>
        {values.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
    </label>
  );
}

function CreatePlan({ courseId }: { courseId: string }) {
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">New assessment plan</h2>
      <AuthorForm courseId={courseId} operation="create_plan" label="Create draft plan">
        <TextField name="title" label="Plan title" />
        <TextField
          name="period"
          label="Academic period (e.g. 2027 Semester 1)"
          maxLength={80}
        />
      </AuthorForm>
    </section>
  );
}

function QuestionBank({ courseId, bank }: { courseId: string; bank: BankQuestion[] }) {
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Module question bank</h2>
      <p className="text-sm text-slate-600">
        Reusable questions and private marking guidance.
      </p>
      <AuthorForm courseId={courseId} operation="create_question" label="Save question">
        <TextField name="topic" label="Topic" />
        <SelectField name="difficulty" label="Difficulty" values={difficulties} />
        <TextField
          name="learning_outcome"
          label="Learning outcome"
          maxLength={500}
          required={false}
        />
        <SelectField name="kind" label="Response type" values={questionKinds} />
        <TextArea name="prompt" label="Question" maxLength={6000} required />
        <TextArea
          name="marking_guidance"
          label="Private marking guidance"
          maxLength={6000}
        />
        <label className="block text-sm font-medium">
          Marks
          <input
            name="points"
            type="number"
            min={1}
            max={100}
            required
            className={field}
          />
        </label>
      </AuthorForm>
      <h3 className="font-bold">Saved questions ({bank.length}, up to 300)</h3>
      {bank.map((item) => (
        <details key={item.id} className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer font-semibold">
            {item.topic} · {item.difficulty} · {item.points} marks
          </summary>
          <p className="mt-2 whitespace-pre-wrap">{item.prompt}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
            Guidance: {item.marking_guidance || "Not supplied"}
          </p>
        </details>
      ))}
    </section>
  );
}

function CreateAssessment({ courseId, planId }: { courseId: string; planId: string }) {
  return (
    <AuthorForm
      courseId={courseId}
      operation="create_assessment"
      ids={{ plan_id: planId }}
      label="Add assessment"
    >
      <TextField name="title" label="Assessment title" />
      <SelectField name="kind" label="Assessment type" values={assessmentKinds} />
      <label className="block text-sm font-medium">
        Module weighting (%)
        <input className={field} name="weight" type="number" min={1} max={100} required />
      </label>
      <TextArea name="instructions" label="Instructions" maxLength={4000} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Opens (SAST)
          <input className={field} name="opens_at" type="datetime-local" required />
        </label>
        <label className="text-sm font-medium">
          Closes (SAST)
          <input className={field} name="closes_at" type="datetime-local" required />
        </label>
      </div>
    </AuthorForm>
  );
}

function PlanCard({
  courseId,
  plan,
  items,
}: {
  courseId: string;
  plan: AssessmentPlan;
  items: Assessment[];
}) {
  const draft = plan.status === "draft";
  const weight = totalWeight(items);
  return (
    <article className={panel}>
      <h3 className="text-lg font-bold">
        {plan.title} · {plan.period}
      </h3>
      <p className="text-sm font-semibold capitalize">
        {plan.status} · {weight}% total weighting
      </p>
      {!draft && (
        <Link
          className={link}
          href={"/lecturers/" + courseId + "/assessments/gradebook/" + plan.id}
        >
          Gradebook, moderation and analytics →
        </Link>
      )}
      {items.map((item) => (
        <div key={item.id} className="rounded-lg border border-slate-200 p-3">
          <Link
            className={link}
            href={"/lecturers/" + courseId + "/assessments/" + item.id}
          >
            {item.title} →
          </Link>
          <p className="text-sm capitalize">
            {item.kind} · {item.weight}% · closes {assessmentDate(item.closes_at)} SAST
          </p>
        </div>
      ))}
      {draft && (
        <>
          <CreateAssessment courseId={courseId} planId={plan.id} />
          <p className="text-sm text-slate-600">
            Publication freezes the plan. All assessments need questions, future deadlines
            and weights totalling 100%.
          </p>
          {weight === 100 && (
            <AuthorForm
              courseId={courseId}
              operation="publish_plan"
              ids={{ plan_id: plan.id }}
              label="Publish complete plan"
            />
          )}
          <AuthorForm
            courseId={courseId}
            operation="remove_plan"
            ids={{ plan_id: plan.id }}
            label="Delete draft plan"
          />
        </>
      )}
    </article>
  );
}

export default async function AssessmentCentre({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const { id } = await params;
  const { token } = await requireAssessmentStaff(id);
  const [plans, assessments, bank, { result }] = await Promise.all([
    getAssessmentPlans(token, id),
    getAssessments(token, id),
    getQuestionBank(token, id),
    searchParams,
  ]);
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-5 py-10"
    >
      <Link className={link} href={"/lecturers/" + id}>
        ← Module workspace
      </Link>
      <h1 className="text-3xl font-bold">Assessment centre</h1>
      {result && (
        <p role="status">
          {result === "saved"
            ? "Changes saved."
            : "Operation failed. Check permissions, required fields and publication rules."}
        </p>
      )}
      {plans === null || assessments === null || bank === null ? (
        <p role="alert">Assessment service unavailable.</p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <CreatePlan courseId={id} />
            <h2 className="text-xl font-bold">Assessment plans</h2>
            {plans.map((plan) => (
              <PlanCard
                key={plan.id}
                courseId={id}
                plan={plan}
                items={assessments.filter((item) => item.plan_id === plan.id)}
              />
            ))}
          </div>
          <QuestionBank courseId={id} bank={bank} />
        </div>
      )}
    </main>
  );
}

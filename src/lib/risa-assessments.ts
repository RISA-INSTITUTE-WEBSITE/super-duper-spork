import { requestStudentBackend } from "./student-auth-api";
import { uuidPattern } from "./risa-course-curriculum";

export const assessmentKinds = [
  "test",
  "assignment",
  "quiz",
  "exam",
  "practical",
  "project",
  "presentation",
] as const;
export const questionKinds = [
  "short",
  "numeric",
  "derivation",
  "essay",
  "code",
  "practical",
] as const;
export const difficulties = ["introductory", "intermediate", "advanced"] as const;
export const authorActions = [
  "create_plan",
  "create_question",
  "create_assessment",
  "attach_question",
  "remove_question",
  "remove_assessment",
  "remove_plan",
  "publish_plan",
] as const;
export type AuthorAction = (typeof authorActions)[number];

export type AssessmentPlan = {
  id: string;
  title: string;
  period: string;
  status: "draft" | "published";
};
export type Assessment = {
  id: string;
  plan_id: string;
  title: string;
  kind: string;
  weight: number;
  instructions: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number | null;
};
export type BankQuestion = {
  id: string;
  topic: string;
  difficulty: string;
  learning_outcome: string;
  kind: string;
  prompt: string;
  marking_guidance: string;
  points: number;
};
export type AssessmentQuestion = {
  id: string;
  assessment_id: string;
  bank_id: string;
  position: number;
  kind: string;
  prompt: string;
  points: number;
};
export type AssessmentSubmission = {
  id: string;
  assessment_id: string;
  student_id: string;
  answers: Record<string, string>;
  submitted_at: string;
  integrity_attested?: boolean;
  integrity_digest?: string | null;
};

export async function readRows<T>(token: string, path: string): Promise<T[] | null> {
  const response = await requestStudentBackend(token, "/rest/v1/" + path);
  if (!response?.ok) {
    return null;
  }
  try {
    const rows: unknown = await response.json();
    return Array.isArray(rows) ? (rows as T[]) : null;
  } catch {
    return null;
  }
}

function moduleFilter(courseId: string) {
  return "&course_id=eq." + courseId;
}

export async function getAssessmentPlans(token: string, courseId: string) {
  if (!uuidPattern.test(courseId)) {
    return null;
  }
  return readRows<AssessmentPlan>(
    token,
    "risa_assessment_plans?select=id,title,period,status&order=created_at.desc&limit=100" +
      moduleFilter(courseId),
  );
}

export async function getAssessments(token: string, courseId: string) {
  if (!uuidPattern.test(courseId)) {
    return null;
  }
  return readRows<Assessment>(
    token,
    "risa_assessments?select=id,plan_id,title,kind,weight,instructions,opens_at,closes_at,duration_minutes&order=opens_at.asc&limit=500" +
      moduleFilter(courseId),
  );
}

export async function getQuestionBank(token: string, courseId: string) {
  if (!uuidPattern.test(courseId)) {
    return null;
  }
  return readRows<BankQuestion>(
    token,
    "risa_question_bank?select=id,topic,difficulty,learning_outcome,kind,prompt,marking_guidance,points&order=created_at.desc&limit=300" +
      moduleFilter(courseId),
  );
}

export async function getAssessmentQuestions(token: string, assessmentId: string) {
  if (!uuidPattern.test(assessmentId)) {
    return null;
  }
  return readRows<AssessmentQuestion>(
    token,
    "risa_assessment_questions?select=id,assessment_id,bank_id,position,kind,prompt,points&order=position.asc&limit=50&assessment_id=eq." +
      assessmentId,
  );
}

export async function getAssessmentSubmissions(
  token: string,
  assessmentId: string,
  studentId?: string,
) {
  if (!uuidPattern.test(assessmentId) || (studentId && !uuidPattern.test(studentId))) {
    return null;
  }
  return readRows<AssessmentSubmission>(
    token,
    "risa_assessment_submissions?select=id,assessment_id,student_id,answers,submitted_at,integrity_attested,integrity_digest&order=submitted_at.desc&limit=100&assessment_id=eq." +
      assessmentId +
      (studentId ? "&student_id=eq." + studentId : ""),
  );
}

export async function writeRpc(
  token: string,
  name: string,
  payload: object,
): Promise<boolean> {
  const response = await requestStudentBackend(token, "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response?.ok) {
    return false;
  }
  try {
    const id: unknown = await response.json();
    return typeof id === "string" && uuidPattern.test(id);
  } catch {
    return false;
  }
}

export function isAuthorAction(value: string): value is AuthorAction {
  return authorActions.some((action) => action === value);
}

export async function authorAssessment(
  token: string,
  courseId: string,
  { action, payload }: { action: string; payload: Record<string, string> },
) {
  if (!uuidPattern.test(courseId) || !isAuthorAction(action)) {
    return false;
  }
  return writeRpc(token, "risa_raams_author", {
    p_course: courseId,
    p_action: action,
    p_payload: payload,
  });
}

export async function submitAssessment(
  token: string,
  assessmentId: string,
  answers: Record<string, string>,
) {
  if (!uuidPattern.test(assessmentId) || !validAnswers(answers)) {
    return false;
  }
  return writeRpc(token, "risa_raams_submit", {
    p_assessment: assessmentId,
    p_answers: answers,
  });
}

function validAnswers(answers: Record<string, string>): boolean {
  const entries = Object.entries(answers);
  return (
    entries.length > 0 &&
    entries.length <= 50 &&
    entries.every(
      ([id, value]) =>
        uuidPattern.test(id) &&
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.length <= 8000,
    ) &&
    new TextEncoder().encode(JSON.stringify(answers)).length <= 131072
  );
}

export function assessmentWindow(
  assessment: Pick<Assessment, "opens_at" | "closes_at">,
  now = Date.now(),
) {
  if (now < Date.parse(assessment.opens_at)) {
    return "upcoming";
  }
  if (now >= Date.parse(assessment.closes_at)) {
    return "closed";
  }
  return "open";
}

export function assessmentDate(value: string) {
  return new Intl.DateTimeFormat("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Johannesburg",
  }).format(new Date(value));
}

export function totalWeight(items: Pick<Assessment, "weight">[]) {
  return items.reduce((total, item) => total + item.weight, 0);
}

export async function submitAttestedAssessment(
  token: string,
  assessmentId: string,
  answers: Record<string, string>,
) {
  if (!uuidPattern.test(assessmentId) || !validAnswers(answers)) {
    return false;
  }
  return writeRpc(token, "risa_raams_attested_submit", {
    p_assessment: assessmentId,
    p_answers: answers,
    p_attested: true,
  });
}

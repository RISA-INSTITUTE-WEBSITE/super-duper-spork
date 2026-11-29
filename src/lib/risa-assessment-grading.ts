import { readRows, writeRpc } from "./risa-assessments";
import { requestStudentBackend } from "./student-auth-api";
import { uuidPattern } from "./risa-course-curriculum";

export type Attempt = { id: string; deadline: string; started_at: string };
export type MarkRule = {
  question_id: string;
  mode: "manual" | "exact" | "numeric";
  expected: string;
  tolerance: number;
  rubric: Record<string, number>;
};
export type QuestionMark = {
  question_id: string;
  awarded: number;
  criteria: Record<string, number>;
  feedback: string;
  method: "manual" | "automatic";
};
export type Grade = {
  covered_weight: number;
  provisional_final: number | null;
  components: {
    id: string;
    title: string;
    weight: number;
    earned: number | null;
    possible: number;
    contribution: number | null;
    marked: number;
    questions: number;
  }[];
};

export async function getAttempt(token: string, assessmentId: string, studentId: string) {
  if (![assessmentId, studentId].every((id) => uuidPattern.test(id))) {
    return null;
  }
  return readRows<Attempt>(
    token,
    "risa_assessment_attempts?select=id,deadline,started_at&assessment_id=eq." +
      assessmentId +
      "&student_id=eq." +
      studentId +
      "&limit=1",
  );
}

export async function startAttempt(token: string, assessmentId: string) {
  return (
    uuidPattern.test(assessmentId) &&
    writeRpc(token, "risa_raams_start", { p_assessment: assessmentId })
  );
}

export async function getMarkRules(
  token: string,
  courseId: string,
  questionIds: string[],
) {
  if (
    !uuidPattern.test(courseId) ||
    questionIds.length > 50 ||
    !questionIds.every((id) => uuidPattern.test(id))
  ) {
    return null;
  }
  if (!questionIds.length) {
    return [];
  }
  return readRows<MarkRule>(
    token,
    "risa_assessment_marking_rules?select=question_id,mode,expected,tolerance,rubric&course_id=eq." +
      courseId +
      "&question_id=in.(" +
      questionIds.join(",") +
      ")&limit=50",
  );
}

export async function getQuestionMarks(token: string, submissionId: string) {
  if (!uuidPattern.test(submissionId)) {
    return null;
  }
  return readRows<QuestionMark>(
    token,
    "risa_assessment_marks?select=question_id,awarded,criteria,feedback,method&submission_id=eq." +
      submissionId +
      "&limit=50",
  );
}

export function parseRubric(raw: string): Record<string, number> {
  if (!raw.trim()) {
    return {};
  }
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Enter a JSON object of criterion names and marks.");
  }
  const entries = Object.entries(data);
  if (
    entries.length > 8 ||
    !entries.every(
      ([key, value]) =>
        key.trim().length > 0 &&
        key.length <= 120 &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 100,
    )
  ) {
    throw new Error("Invalid rubric criteria.");
  }
  return Object.fromEntries(entries);
}

export async function configureGrading(
  token: string,
  courseId: string,
  input: { action: string; payload: object },
) {
  if (!uuidPattern.test(courseId) || !["duration", "rule"].includes(input.action)) {
    return false;
  }
  return writeRpc(token, "risa_raams_configure", {
    p_course: courseId,
    p_action: input.action,
    p_payload: input.payload,
  });
}

export async function saveManualMark(
  token: string,
  input: {
    submissionId: string;
    questionId: string;
    scores: Record<string, number>;
    feedback: string;
  },
) {
  if (![input.submissionId, input.questionId].every((id) => uuidPattern.test(id))) {
    return false;
  }
  return writeRpc(token, "risa_raams_manual_mark", {
    p_submission: input.submissionId,
    p_question: input.questionId,
    p_payload: { scores: input.scores, feedback: input.feedback },
  });
}

export async function getProvisionalGrade(
  token: string,
  planId: string,
  studentId: string,
): Promise<Grade | null> {
  if (![planId, studentId].every((id) => uuidPattern.test(id))) {
    return null;
  }
  const response = await requestStudentBackend(token, "/rest/v1/rpc/risa_raams_grade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_plan: planId, p_student: studentId }),
  });
  if (!response?.ok) {
    return null;
  }
  try {
    const result = (await response.json()) as Grade;
    return Array.isArray(result?.components) ? result : null;
  } catch {
    return null;
  }
}

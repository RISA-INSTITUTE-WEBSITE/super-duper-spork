import { readRows, writeRpc } from "./risa-assessments";
import { requestStudentBackend } from "./student-auth-api";
import { uuidPattern } from "./risa-course-curriculum";
import type { Grade } from "./risa-assessment-grading";

export type GradebookRow = {
  student_id: string;
  submissions: number;
  covered_weight: number;
  final_mark: number | null;
  review_id: string | null;
  status: "not_requested" | "pending" | "approved" | "returned" | "published";
};
export type Gradebook = {
  total: number;
  rows: GradebookRow[];
  analytics: {
    fully_marked: number;
    incomplete: number;
    published: number;
    mean: number | null;
    minimum: number | null;
    maximum: number | null;
    bands: number[];
  };
};
export type ResultReview = {
  id: string;
  student_id: string;
  status: GradebookRow["status"];
  proposed_by: string;
  reviewed_by: string | null;
  snapshot: Grade;
  review_note: string | null;
};
export type PublishedResult = {
  id: string;
  course_id: string;
  plan_title: string;
  period: string;
  final_mark: number;
  components: Grade["components"];
  published_at: string;
  original_final_mark?: number;
  amended_at?: string | null;
  version?: number;
};
export type Reassessment = {
  id: string;
  result_id: string;
  student_id: string;
  reason: string;
  status: "pending" | "approved" | "declined";
  decision_note: string | null;
  opens_at: string | null;
  closes_at: string | null;
};

export function validGradebookOffset(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 1000000;
}

function validGradebook(data: Gradebook | null): data is Gradebook {
  return Array.isArray(data?.rows) && Array.isArray(data?.analytics?.bands);
}

export async function getGradebook(
  token: string,
  planId: string,
  offset: number,
): Promise<Gradebook | null> {
  if (!uuidPattern.test(planId) || !validGradebookOffset(offset)) {
    return null;
  }
  const response = await requestStudentBackend(
    token,
    "/rest/v1/rpc/risa_raams_gradebook",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_plan: planId, p_offset: offset }),
    },
  );
  if (!response?.ok) {
    return null;
  }
  try {
    const data = (await response.json()) as Gradebook;
    return validGradebook(data) ? data : null;
  } catch {
    return null;
  }
}

export async function getResultReview(token: string, reviewId: string) {
  if (!uuidPattern.test(reviewId)) {
    return null;
  }
  return readRows<ResultReview>(
    token,
    "risa_result_reviews?select=id,student_id,status,proposed_by,reviewed_by,snapshot,review_note&id=eq." +
      reviewId +
      "&limit=1",
  );
}

export async function getPublishedResults(token: string, studentId: string) {
  if (!uuidPattern.test(studentId)) {
    return null;
  }
  return readRows<PublishedResult>(
    token,
    "risa_current_results?select=id,course_id,plan_title,period,final_mark,components,published_at,original_final_mark,amended_at,version&student_id=eq." +
      studentId +
      "&order=published_at.desc&limit=100",
  );
}

export async function getReassessments(
  token: string,
  filter: { planId?: string; studentId?: string },
) {
  const ids = Object.values(filter);
  if (
    ids.length !== 1 ||
    !ids.every((id) => typeof id === "string" && uuidPattern.test(id))
  ) {
    return null;
  }
  const column = filter.planId ? "plan_id" : "student_id";
  return readRows<Reassessment>(
    token,
    "risa_reassessment_requests?select=id,result_id,student_id,reason,status,decision_note,opens_at,closes_at&order=requested_at.desc&limit=100&" +
      column +
      "=eq." +
      ids[0],
  );
}

export async function requestReview(token: string, planId: string, studentId: string) {
  return (
    [planId, studentId].every((id) => uuidPattern.test(id)) &&
    writeRpc(token, "risa_raams_request_review", { p_plan: planId, p_student: studentId })
  );
}

export async function reviewResult(
  token: string,
  input: { id: string; decision: string; note: string },
) {
  return (
    uuidPattern.test(input.id) &&
    ["approved", "returned"].includes(input.decision) &&
    writeRpc(token, "risa_raams_review_result", {
      p_review: input.id,
      p_decision: input.decision,
      p_note: input.note,
    })
  );
}

export async function publishResult(token: string, id: string) {
  return (
    uuidPattern.test(id) && writeRpc(token, "risa_raams_publish_result", { p_review: id })
  );
}

export async function requestReassessment(token: string, id: string, reason: string) {
  return (
    uuidPattern.test(id) &&
    reason.trim().length > 0 &&
    reason.length <= 2000 &&
    writeRpc(token, "risa_raams_request_reassessment", { p_result: id, p_reason: reason })
  );
}

export async function decideReassessment(
  token: string,
  input: { id: string; decision: string; note: string; opens: string; closes: string },
) {
  return (
    uuidPattern.test(input.id) &&
    ["approved", "declined"].includes(input.decision) &&
    writeRpc(token, "risa_raams_decide_reassessment", {
      p_request: input.id,
      p_decision: input.decision,
      p_payload: { note: input.note, opens_at: input.opens, closes_at: input.closes },
    })
  );
}

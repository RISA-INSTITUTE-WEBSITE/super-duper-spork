import { readRows, writeRpc } from "./risa-assessments";
import { requestStudentBackend } from "./student-auth-api";
import { uuidPattern } from "./risa-course-curriculum";
import type { PublishedResult } from "./risa-assessment-results";

export type Appeal = {
  id: string;
  result_id: string;
  assessment_id: string;
  reason: string;
  status: "pending" | "proposed" | "corrected" | "dismissed";
  decision_note: string | null;
};
export type StaffAppeal = Appeal & {
  student_id: string;
  proposed_by: string | null;
  proposed_earned: number | null;
  proposal_note: string | null;
};
export const transcriptFields =
  "id,course_id,plan_title,period,final_mark,components,published_at,original_final_mark,amended_at,version";

export async function getTranscriptPage(
  token: string,
  studentId: string,
  offset: number,
) {
  if (
    !uuidPattern.test(studentId) ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > 1000000
  ) {
    return null;
  }
  return readRows<PublishedResult>(
    token,
    "risa_current_results?select=" +
      transcriptFields +
      "&student_id=eq." +
      studentId +
      "&order=published_at.desc,id.asc&limit=101&offset=" +
      offset,
  );
}

export async function getOwnAppeals(token: string): Promise<Appeal[] | null> {
  const response = await requestStudentBackend(
    token,
    "/rest/v1/rpc/risa_raams_my_appeals",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  );
  if (!response?.ok) {
    return null;
  }
  try {
    const data: unknown = await response.json();
    return Array.isArray(data) ? (data as Appeal[]) : null;
  } catch {
    return null;
  }
}

export async function getStaffAppeals(token: string, planId: string) {
  if (!uuidPattern.test(planId)) {
    return null;
  }
  return readRows<StaffAppeal>(
    token,
    "risa_result_appeals?select=id,result_id,assessment_id,student_id,reason,status,decision_note,proposed_by,proposed_earned,proposal_note&plan_id=eq." +
      planId +
      "&order=created_at.desc&limit=100",
  );
}

export async function requestAppeal(
  token: string,
  input: { resultId: string; assessmentId: string; reason: string },
) {
  return (
    [input.resultId, input.assessmentId].every((id) => uuidPattern.test(id)) &&
    input.reason.trim().length > 0 &&
    input.reason.length <= 2000 &&
    writeRpc(token, "risa_raams_appeal", {
      p_result: input.resultId,
      p_assessment: input.assessmentId,
      p_reason: input.reason,
    })
  );
}

export async function proposeAmendment(
  token: string,
  input: { id: string; earned: number; note: string },
) {
  return (
    uuidPattern.test(input.id) &&
    Number.isFinite(input.earned) &&
    input.earned >= 0 &&
    writeRpc(token, "risa_raams_propose_amendment", {
      p_appeal: input.id,
      p_earned: input.earned,
      p_note: input.note,
    })
  );
}

export async function decideAppeal(
  token: string,
  input: { id: string; decision: string; note: string },
) {
  return (
    uuidPattern.test(input.id) &&
    ["approve", "dismiss"].includes(input.decision) &&
    writeRpc(token, "risa_raams_decide_appeal", {
      p_appeal: input.id,
      p_decision: input.decision,
      p_note: input.note,
    })
  );
}

export async function getAppealResult(token: string, id: string) {
  if (!uuidPattern.test(id)) {
    return null;
  }
  return readRows<PublishedResult>(
    token,
    "risa_current_results?select=" + transcriptFields + "&id=eq." + id + "&limit=1",
  );
}

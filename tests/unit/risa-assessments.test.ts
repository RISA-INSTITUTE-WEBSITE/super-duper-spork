import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assessmentWindow,
  totalWeight,
  isAuthorAction,
  authorAssessment,
  submitAssessment,
  getAssessmentPlans,
  getAssessments,
  getQuestionBank,
  getAssessmentQuestions,
  getAssessmentSubmissions,
  assessmentDate,
} from "@/lib/risa-assessments";

vi.mock("@/lib/student-auth-api", () => ({ requestStudentBackend: vi.fn() }));
import { requestStudentBackend } from "@/lib/student-auth-api";

const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const backend = vi.mocked(requestStudentBackend);
afterEach(() => backend.mockReset());

describe("RAAMS gateway", () => {
  it("calculates weight totals and assessment windows", () => {
    const item = { opens_at: "2026-01-01T00:00:00Z", closes_at: "2026-01-02T00:00:00Z" };
    expect(assessmentWindow(item, Date.parse("2025-12-31"))).toBe("upcoming");
    expect(assessmentWindow(item, Date.parse("2026-01-01"))).toBe("open");
    expect(assessmentWindow(item, Date.parse("2026-01-02"))).toBe("closed");
    expect(totalWeight([{ weight: 60 }, { weight: 40 }])).toBe(100);
    expect(assessmentDate(item.opens_at)).toBeTruthy();
    expect(isAuthorAction("publish_plan")).toBe(true);
    expect(isAuthorAction("arbitrary")).toBe(false);
  });
  it("scopes reads and never requests marking guidance from assessment snapshots", async () => {
    backend.mockImplementation(async () => Response.json([]));
    await getAssessmentPlans("jwt", id);
    await getAssessments("jwt", id);
    await getQuestionBank("jwt", id);
    await getAssessmentQuestions("jwt", id);
    await getAssessmentSubmissions("jwt", id, other);
    await getAssessmentSubmissions("jwt", id);
    expect(backend.mock.calls[0][1]).toContain("course_id=eq." + id);
    expect(backend.mock.calls[2][1]).toContain("marking_guidance");
    expect(backend.mock.calls[3][1]).not.toContain("marking_guidance");
    expect(backend.mock.calls[4][1]).toContain("student_id=eq." + other);
  });
  it("rejects invalid identifiers and unavailable backend data", async () => {
    expect(await getAssessmentPlans("jwt", "bad")).toBeNull();
    expect(await getAssessments("jwt", "bad")).toBeNull();
    expect(await getQuestionBank("jwt", "bad")).toBeNull();
    expect(await getAssessmentQuestions("jwt", "bad")).toBeNull();
    expect(await getAssessmentSubmissions("jwt", id, "bad")).toBeNull();
    expect(await getAssessmentSubmissions("jwt", "bad")).toBeNull();
    expect(backend).not.toHaveBeenCalled();
    backend
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response("bad"));
    expect(await getAssessmentPlans("jwt", id)).toBeNull();
    expect(await getAssessmentPlans("jwt", id)).toBeNull();
    expect(await getAssessmentPlans("jwt", id)).toBeNull();
  });
  it("sends authorized operations only through the RPC and validates responses", async () => {
    backend.mockResolvedValueOnce(Response.json(id));
    expect(
      await authorAssessment("jwt", id, {
        action: "create_plan",
        payload: { title: "Test" },
      }),
    ).toBe(true);
    expect(backend).toHaveBeenCalledWith(
      "jwt",
      "/rest/v1/rpc/risa_raams_author",
      expect.objectContaining({ method: "POST" }),
    );
    expect(
      await authorAssessment("jwt", "bad", { action: "create_plan", payload: {} }),
    ).toBe(false);
    expect(await authorAssessment("jwt", id, { action: "unknown", payload: {} })).toBe(
      false,
    );
    backend
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json(false))
      .mockResolvedValueOnce(new Response("bad"));
    expect(
      await authorAssessment("jwt", id, { action: "publish_plan", payload: {} }),
    ).toBe(false);
    expect(
      await authorAssessment("jwt", id, { action: "publish_plan", payload: {} }),
    ).toBe(false);
    expect(
      await authorAssessment("jwt", id, { action: "publish_plan", payload: {} }),
    ).toBe(false);
  });
  it("rejects empty, invalid, oversized and forged answers before submission", async () => {
    expect(await submitAssessment("jwt", id, {})).toBe(false);
    expect(await submitAssessment("jwt", id, { bad: "answer" })).toBe(false);
    expect(await submitAssessment("jwt", id, { [other]: " " })).toBe(false);
    expect(await submitAssessment("jwt", id, { [other]: "a".repeat(8001) })).toBe(false);
    expect(await submitAssessment("jwt", "bad", { [other]: "answer" })).toBe(false);
    expect(backend).not.toHaveBeenCalled();
    backend.mockResolvedValueOnce(Response.json(id));
    expect(await submitAssessment("jwt", id, { [other]: "answer" })).toBe(true);
    expect(backend).toHaveBeenCalledWith(
      "jwt",
      "/rest/v1/rpc/risa_raams_submit",
      expect.objectContaining({
        body: JSON.stringify({ p_assessment: id, p_answers: { [other]: "answer" } }),
      }),
    );
  });
});

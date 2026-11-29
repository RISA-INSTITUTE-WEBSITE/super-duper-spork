import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getGradebook,
  getResultReview,
  getPublishedResults,
  getReassessments,
  validGradebookOffset,
  requestReview,
  reviewResult,
  publishResult,
  requestReassessment,
  decideReassessment,
} from "@/lib/risa-assessment-results";
import { requestStudentBackend } from "@/lib/student-auth-api";

vi.mock("@/lib/student-auth-api", () => ({ requestStudentBackend: vi.fn() }));
const backend = vi.mocked(requestStudentBackend);
const id = "11111111-1111-4111-8111-111111111111";
afterEach(() => backend.mockReset());

describe("RAAMS results gateway", () => {
  it("bounds pages and reads valid cohort data", async () => {
    expect(validGradebookOffset(-1)).toBe(false);
    expect(validGradebookOffset(1.5)).toBe(false);
    expect(validGradebookOffset(1000001)).toBe(false);
    expect(validGradebookOffset(50)).toBe(true);
    expect(await getGradebook("jwt", "bad", 0)).toBeNull();
    expect(await getGradebook("jwt", id, -1)).toBeNull();
    backend
      .mockResolvedValueOnce(
        Response.json({ rows: [], analytics: { bands: [0, 0, 0, 0] }, total: 0 }),
      )
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response("bad"));
    expect((await getGradebook("jwt", id, 0))?.total).toBe(0);
    expect(await getGradebook("jwt", id, 0)).toBeNull();
    expect(await getGradebook("jwt", id, 0)).toBeNull();
    expect(await getGradebook("jwt", id, 0)).toBeNull();
  });
  it("scopes reads to the requested result or learner", async () => {
    backend.mockImplementation(async () => Response.json([]));
    expect(await getResultReview("jwt", id)).toEqual([]);
    expect(await getPublishedResults("jwt", id)).toEqual([]);
    expect(await getReassessments("jwt", { planId: id })).toEqual([]);
    expect(await getReassessments("jwt", { studentId: id })).toEqual([]);
    expect(await getReassessments("jwt", {})).toBeNull();
    expect(await getReassessments("jwt", { studentId: "bad" })).toBeNull();
    expect(await getPublishedResults("jwt", "bad")).toBeNull();
    expect(await getResultReview("jwt", "bad")).toBeNull();
  });
  it("calls only explicit result operations", async () => {
    backend.mockImplementation(async () => Response.json(id));
    expect(await requestReview("jwt", id, id)).toBe(true);
    expect(
      await reviewResult("jwt", { id, decision: "approved", note: "verified" }),
    ).toBe(true);
    expect(await publishResult("jwt", id)).toBe(true);
    expect(await requestReassessment("jwt", id, "Reason")).toBe(true);
    expect(
      await decideReassessment("jwt", {
        id,
        decision: "declined",
        note: "Reason",
        opens: "",
        closes: "",
      }),
    ).toBe(true);
    expect(await requestReview("jwt", "bad", id)).toBe(false);
    expect(await reviewResult("jwt", { id, decision: "wrong", note: "" })).toBe(false);
    expect(await publishResult("jwt", "bad")).toBe(false);
    expect(await requestReassessment("jwt", id, " ")).toBe(false);
    expect(
      await decideReassessment("jwt", {
        id,
        decision: "wrong",
        note: "",
        opens: "",
        closes: "",
      }),
    ).toBe(false);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAttempt,
  startAttempt,
  getMarkRules,
  getQuestionMarks,
  parseRubric,
  configureGrading,
  saveManualMark,
  getProvisionalGrade,
} from "@/lib/risa-assessment-grading";
import { secondsRemaining } from "@/lib/risa-assessment-time";
import { requestStudentBackend } from "@/lib/student-auth-api";

vi.mock("@/lib/student-auth-api", () => ({ requestStudentBackend: vi.fn() }));
const backend = vi.mocked(requestStudentBackend);
const id = "11111111-1111-4111-8111-111111111111";
afterEach(() => backend.mockReset());

describe("RAAMS grading gateway", () => {
  it("validates timer and rubric inputs", () => {
    expect(
      secondsRemaining("2026-12-01T00:01:00Z", Date.parse("2026-12-01T00:00:00Z")),
    ).toBe(60);
    expect(
      secondsRemaining("2026-12-01T00:01:00Z", Date.parse("2026-12-01T00:02:00Z")),
    ).toBe(0);
    expect(parseRubric("")).toEqual({});
    expect(parseRubric('{"Method":3}')).toEqual({ Method: 3 });
    expect(() => parseRubric("[]")).toThrow();
    expect(() => parseRubric('{"Method":-1}')).toThrow();
  });
  it("uses bounded authenticated reads", async () => {
    backend.mockImplementation(async () => Response.json([]));
    expect(await getAttempt("jwt", id, id)).toEqual([]);
    expect(await getMarkRules("jwt", id, [id])).toEqual([]);
    expect(await getQuestionMarks("jwt", id)).toEqual([]);
    expect(await getMarkRules("jwt", id, [])).toEqual([]);
    expect(await getAttempt("jwt", "bad", id)).toBeNull();
    expect(await getMarkRules("jwt", id, ["bad"])).toBeNull();
    expect(await getQuestionMarks("jwt", "bad")).toBeNull();
  });
  it("routes writes through validated RPCs", async () => {
    backend.mockImplementation(async () => Response.json(id));
    expect(await startAttempt("jwt", id)).toBe(true);
    expect(
      await configureGrading("jwt", id, { action: "duration", payload: { minutes: 30 } }),
    ).toBe(true);
    expect(
      await saveManualMark("jwt", {
        submissionId: id,
        questionId: id,
        scores: { Overall: 3 },
        feedback: "OK",
      }),
    ).toBe(true);
    expect(await startAttempt("jwt", "bad")).toBe(false);
    expect(await configureGrading("jwt", id, { action: "bad", payload: {} })).toBe(false);
    expect(
      await saveManualMark("jwt", {
        submissionId: "bad",
        questionId: id,
        scores: {},
        feedback: "",
      }),
    ).toBe(false);
  });
  it("preserves incomplete grades and handles failed responses", async () => {
    backend
      .mockResolvedValueOnce(
        Response.json({ covered_weight: 60, provisional_final: null, components: [] }),
      )
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response("bad"));
    expect((await getProvisionalGrade("jwt", id, id))?.provisional_final).toBeNull();
    expect(await getProvisionalGrade("jwt", id, id)).toBeNull();
    expect(await getProvisionalGrade("jwt", id, id)).toBeNull();
    expect(await getProvisionalGrade("jwt", id, id)).toBeNull();
    expect(await getProvisionalGrade("jwt", "bad", id)).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getTranscriptPage,
  getOwnAppeals,
  getStaffAppeals,
  requestAppeal,
  proposeAmendment,
  decideAppeal,
  getAppealResult,
} from "@/lib/risa-assessment-integrity";
import { submitAttestedAssessment } from "@/lib/risa-assessments";
import { requestStudentBackend } from "@/lib/student-auth-api";

vi.mock("@/lib/student-auth-api", () => ({ requestStudentBackend: vi.fn() }));
const backend = vi.mocked(requestStudentBackend);
const id = "11111111-1111-4111-8111-111111111111";
afterEach(() => backend.mockReset());

describe("Academic record and integrity gateway", () => {
  it("reads scoped effective results and rejects invalid pages", async () => {
    backend.mockImplementation(async () => Response.json([]));
    expect(await getTranscriptPage("jwt", id, 0)).toEqual([]);
    expect(backend.mock.calls[0][1]).toContain("risa_current_results");
    expect(await getTranscriptPage("jwt", id, -1)).toBeNull();
    expect(await getTranscriptPage("jwt", "bad", 0)).toBeNull();
    expect(await getAppealResult("jwt", id)).toEqual([]);
    expect(await getAppealResult("jwt", "bad")).toBeNull();
    expect(await getStaffAppeals("jwt", id)).toEqual([]);
    expect(await getStaffAppeals("jwt", "bad")).toBeNull();
  });
  it("fails closed on malformed own appeal responses", async () => {
    backend
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response("bad"));
    expect(await getOwnAppeals("jwt")).toEqual([]);
    expect(await getOwnAppeals("jwt")).toBeNull();
    expect(await getOwnAppeals("jwt")).toBeNull();
    expect(await getOwnAppeals("jwt")).toBeNull();
  });
  it("uses authorized RPCs for appeals and explicit submission declarations", async () => {
    backend.mockImplementation(async () => Response.json(id));
    expect(
      await requestAppeal("jwt", { resultId: id, assessmentId: id, reason: "Review" }),
    ).toBe(true);
    expect(await proposeAmendment("jwt", { id, earned: 9, note: "Verified" })).toBe(true);
    expect(await decideAppeal("jwt", { id, decision: "approve", note: "Verified" })).toBe(
      true,
    );
    expect(await submitAttestedAssessment("jwt", id, { [id]: "Answer" })).toBe(true);
    expect(backend.mock.calls[3][1]).toContain("risa_raams_attested_submit");
    expect(JSON.parse(String(backend.mock.calls[3][2]?.body)).p_attested).toBe(true);
    expect(
      await requestAppeal("jwt", { resultId: id, assessmentId: id, reason: " " }),
    ).toBe(false);
    expect(await proposeAmendment("jwt", { id, earned: NaN, note: "Bad" })).toBe(false);
    expect(await decideAppeal("jwt", { id, decision: "wrong", note: "Bad" })).toBe(false);
    expect(await submitAttestedAssessment("jwt", id, {})).toBe(false);
  });
});

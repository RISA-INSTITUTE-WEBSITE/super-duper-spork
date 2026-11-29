import { afterEach, describe, expect, it, vi } from "vitest";

import { releaseLabSlot, reserveLabSlot } from "@/lib/risa-lab-capacity";
import { reportRuntimeFailure } from "@/lib/risa-runtime-observability";

vi.mock("@/lib/student-auth-api", () => ({ requestStudentBackend: vi.fn() }));
import { requestStudentBackend } from "@/lib/student-auth-api";

afterEach(() => vi.restoreAllMocks());

describe("Lab capacity gateway", () => {
  it.each([true, false])(
    "sends a bounded slot operation: release=%s",
    async (release) => {
      vi.mocked(requestStudentBackend).mockResolvedValueOnce(Response.json(true));
      const operation = release ? releaseLabSlot : reserveLabSlot;
      expect(await operation("jwt", "lease")).toBe(true);
      expect(requestStudentBackend).toHaveBeenLastCalledWith(
        "jwt",
        "/rest/v1/rpc/risa_change_lab_slot",
        expect.objectContaining({
          body: JSON.stringify({ p_lease: "lease", p_release: release }),
        }),
      );
    },
  );

  it("fails closed on denial or malformed responses", async () => {
    vi.mocked(requestStudentBackend)
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response("not-json"))
      .mockResolvedValueOnce(Response.json(false));
    expect(await reserveLabSlot("jwt", "lease")).toBe(false);
    expect(await reserveLabSlot("jwt", "lease")).toBe(false);
    expect(await reserveLabSlot("jwt", "lease")).toBe(false);
  });
});

describe("Redacted runtime diagnostics", () => {
  it("emits only bounded operational metadata", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    reportRuntimeFailure("provider", 12.4, 429);
    expect(JSON.parse(warn.mock.calls[0][0])).toEqual({
      event: "risa.runtime.failure",
      kind: "provider",
      duration_ms: 12,
      status: 429,
    });
    reportRuntimeFailure("transport", -1);
    expect(JSON.parse(warn.mock.calls[1][0])).toEqual({
      event: "risa.runtime.failure",
      kind: "transport",
      duration_ms: 0,
    });
  });
});

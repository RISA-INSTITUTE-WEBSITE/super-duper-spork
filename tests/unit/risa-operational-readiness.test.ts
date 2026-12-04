import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  readAdminAudit,
  readOperationalEvidence,
  verifiedTokenAssurance,
} from "@/lib/risa-operational-readiness";

const fetchMock = vi.fn();
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });
function token(claims: object) {
  return (
    "header." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".signature"
  );
}

beforeEach(() => {
  vi.stubEnv("RISA_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("RISA_SUPABASE_PUBLISHABLE_KEY", "public-test");
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("RISA operational evidence", () => {
  it("interprets assurance only for a verified matching identity and unexpired token", () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    expect(verifiedTokenAssurance(token({ sub: "a", exp, aal: "aal2" }), "a")).toBe(
      "aal2",
    );
    expect(verifiedTokenAssurance(token({ sub: "a", exp }), "a")).toBe("aal1");
    expect(verifiedTokenAssurance(token({ sub: "b", exp, aal: "aal2" }), "a")).toBe(
      "unknown",
    );
    expect(verifiedTokenAssurance(token({ sub: "a", exp: 0, aal: "aal2" }), "a")).toBe(
      "unknown",
    );
    expect(verifiedTokenAssurance("bad", "a")).toBe("unknown");
    expect(verifiedTokenAssurance("x.invalid.x", "a")).toBe("unknown");
  });

  it("paginates bounded audit records without retrieving resource payloads", async () => {
    const events = Array.from({ length: 51 }, (_, i) => ({
      id: 100 - i,
      occurred_at: "2026-12-05T00:00:00Z",
      actor_id: "actor",
      resource: "risa_courses",
      operation: "UPDATE",
    }));
    fetchMock.mockResolvedValueOnce(reply(events));
    const result = await readAdminAudit("token", "101");
    expect(result?.events).toHaveLength(50);
    expect(result?.next).toBe("51");
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("&id=lt.101");
    expect(url).not.toContain("resource_keys");
    fetchMock.mockResolvedValueOnce(reply([]));
    expect(await readAdminAudit("token", "1&limit=999")).toEqual({
      events: [],
      next: null,
    });
    expect(String(fetchMock.mock.calls[1][0])).not.toContain("999");
  });

  it("distinguishes unavailable and malformed audit evidence", async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 403));
    expect(await readAdminAudit("token")).toBeNull();
    fetchMock.mockResolvedValueOnce(reply([null]));
    expect(await readAdminAudit("token")).toBeNull();
    fetchMock.mockResolvedValueOnce(reply([{ id: 1 }]));
    expect(await readAdminAudit("token")).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response("invalid-json"));
    expect(await readAdminAudit("token")).toBeNull();
  });

  it("reports independent bounded dependency probes", async () => {
    fetchMock.mockResolvedValueOnce(reply([])).mockResolvedValueOnce(reply({}, 503));
    expect(await readOperationalEvidence("token")).toMatchObject({
      audit: true,
      catalogue: false,
    });
  });
});

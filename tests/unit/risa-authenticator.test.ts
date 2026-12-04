import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeRisaPassword,
  discardPendingAuthenticator,
  enrollRisaAuthenticator,
  listRisaAuthFactors,
  revokeRisaAllSessions,
  revokeRisaProofSession,
  verifyRisaAuthenticator,
} from "@/lib/student-auth-api";

const factor = "10000000-0000-4000-8000-000000000001";
const challenge = "20000000-0000-4000-8000-000000000002";
const session = { access_token: "access", refresh_token: "refresh", expires_in: 3600 };
const fetchMock = vi.fn();
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });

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

describe("RISA authenticator gateway", () => {
  it("reads provider factors without disclosing their secrets", async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        factors: [
          {
            id: factor,
            factor_type: "totp",
            status: "verified",
            friendly_name: "Device",
            secret: "never-return",
          },
        ],
      }),
    );
    expect(await listRisaAuthFactors("token")).toEqual([
      { id: factor, type: "totp", status: "verified", name: "Device" },
    ]);
    fetchMock.mockResolvedValueOnce(reply({}));
    expect(await listRisaAuthFactors("token")).toEqual([]);
    fetchMock.mockResolvedValueOnce(reply({ factors: "bad" }));
    expect(await listRisaAuthFactors("token")).toBeNull();
    fetchMock.mockResolvedValueOnce(reply({}, 401));
    expect(await listRisaAuthFactors("token")).toBeNull();
  });

  it("enrolls only provider-returned TOTP secrets", async () => {
    const secret = "ABCDEFGHIJKLMNOP";
    fetchMock.mockResolvedValueOnce(reply({ id: factor, totp: { secret } }));
    expect(await enrollRisaAuthenticator("token")).toEqual({ id: factor, secret });
    expect(fetchMock.mock.calls[0][0]).toContain("/auth/v1/factors");
    fetchMock.mockResolvedValueOnce(reply({ id: "bad", totp: { secret } }));
    expect(await enrollRisaAuthenticator("token")).toBeNull();
    fetchMock.mockResolvedValueOnce(reply({}, 403));
    expect(await enrollRisaAuthenticator("token")).toBeNull();
  });

  it("requires a provider challenge and a six-digit code before replacing a session", async () => {
    expect(await verifyRisaAuthenticator("token", "../bad", "123456")).toBeNull();
    expect(await verifyRisaAuthenticator("token", factor, "123")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock
      .mockResolvedValueOnce(reply({ id: challenge }))
      .mockResolvedValueOnce(reply(session));
    expect(await verifyRisaAuthenticator("token", factor, "123456")).toEqual(session);
    expect(fetchMock.mock.calls[0][0]).toContain("/challenge");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      challenge_id: challenge,
      code: "123456",
    });
    fetchMock.mockResolvedValueOnce(reply({}, 403));
    expect(await verifyRisaAuthenticator("token", factor, "123456")).toBeNull();
    fetchMock.mockResolvedValueOnce(reply({ id: "bad" }));
    expect(await verifyRisaAuthenticator("token", factor, "123456")).toBeNull();
  });

  it("does not remove a verified factor", async () => {
    fetchMock.mockResolvedValueOnce(
      reply({ factors: [{ id: factor, factor_type: "totp", status: "verified" }] }),
    );
    expect(await discardPendingAuthenticator("token", factor)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock
      .mockResolvedValueOnce(
        reply({ factors: [{ id: factor, factor_type: "totp", status: "unverified" }] }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await discardPendingAuthenticator("token", factor)).toBe(true);
    expect(fetchMock.mock.calls[2][1].method).toBe("DELETE");
  });

  it("bounds password changes and distinguishes global and local revocation", async () => {
    expect(await changeRisaPassword("token", "short")).toBe(false);
    expect(await changeRisaPassword("token", "x".repeat(129))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(reply({}));
    expect(await changeRisaPassword("token", "Long-example-password")).toBe(true);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(reply({}, 503));
    expect(await revokeRisaAllSessions("token")).toBe(true);
    expect(await revokeRisaProofSession("token")).toBe(false);
    expect(fetchMock.mock.calls[1][0]).toContain("scope=global");
    expect(fetchMock.mock.calls[2][0]).toContain("scope=local");
  });
});

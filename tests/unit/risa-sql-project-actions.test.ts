import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteSqlProject,
  loadSqlProject,
  saveSqlProject,
} from "@/app/workspace/sql-project-actions";
import { requireAdminSession } from "@/lib/risa-staff-session";
import { requestStudentBackend } from "@/lib/student-auth-api";

vi.mock("@/lib/risa-staff-session", () => ({
  requireAdminSession: vi.fn(),
}));
vi.mock("@/lib/student-auth-api", () => ({
  requestStudentBackend: vi.fn(),
}));

describe("private SQL project actions", () => {
  const owner = "10000000-0000-4000-8000-000000000001";
  const backend = vi.mocked(requestStudentBackend);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireAdminSession).mockResolvedValue({
      token: "fixture",
      identity: { id: owner },
    } as Awaited<ReturnType<typeof requireAdminSession>>);
  });

  it("stores SQL as inert text under the verified owner", async () => {
    backend.mockResolvedValue(new Response(null, { status: 201 }));
    expect(await saveSqlProject("SELECT 1;")).toEqual({ saved: true });
    expect(backend).toHaveBeenCalledWith(
      "fixture",
      "/rest/v1/risa_sql_project_backups?on_conflict=owner_id",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining(owner),
      }),
    );
    expect(await saveSqlProject("x".repeat(2001))).toHaveProperty("error");
    expect(backend).toHaveBeenCalledTimes(1);
  });

  it("loads and deletes only the caller's backup", async () => {
    backend.mockResolvedValueOnce(Response.json([{ dump: "SELECT 1;" }]));
    expect(await loadSqlProject()).toEqual({ dump: "SELECT 1;" });
    expect(backend).toHaveBeenCalledWith(
      "fixture",
      "/rest/v1/risa_sql_project_backups?select=dump&owner_id=eq." + owner,
    );
    backend.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await deleteSqlProject()).toEqual({ deleted: true });
    expect(backend).toHaveBeenLastCalledWith(
      "fixture",
      "/rest/v1/risa_sql_project_backups?owner_id=eq." + owner,
      { method: "DELETE" },
    );
  });

  it("fails closed when access is denied or no valid backup exists", async () => {
    vi.mocked(requireAdminSession).mockRejectedValueOnce(new Error("Forbidden"));
    await expect(saveSqlProject("SELECT 1;")).rejects.toThrow("Forbidden");
    expect(backend).not.toHaveBeenCalled();
    backend.mockResolvedValueOnce(Response.json([]));
    expect(await loadSqlProject()).toHaveProperty("error");
    backend.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await deleteSqlProject()).toHaveProperty("error");
  });
});

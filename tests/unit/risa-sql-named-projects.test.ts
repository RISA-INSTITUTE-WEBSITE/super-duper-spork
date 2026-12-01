import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteNamedSqlProject,
  listNamedSqlProjects,
  loadNamedSqlProject,
  saveNamedSqlProject,
} from "@/app/workspace/sql-named-project-actions";
import { requireAdminSession } from "@/lib/risa-staff-session";
import { requestStudentBackend } from "@/lib/student-auth-api";

vi.mock("@/lib/risa-staff-session", () => ({ requireAdminSession: vi.fn() }));
vi.mock("@/lib/student-auth-api", () => ({ requestStudentBackend: vi.fn() }));

describe("named SQL projects", () => {
  const owner = "10000000-0000-4000-8000-000000000001";
  const backend = vi.mocked(requestStudentBackend);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireAdminSession).mockResolvedValue({
      token: "fixture",
      identity: { id: owner },
    } as Awaited<ReturnType<typeof requireAdminSession>>);
  });

  it("validates slots, names and byte limits before accessing storage", async () => {
    expect(
      await saveNamedSqlProject("sqlite", 11, { name: "Invalid", dump: "SELECT 1" }),
    ).toHaveProperty("error");
    expect(
      await saveNamedSqlProject("mysql", 1, { name: "", dump: "SELECT 1" }),
    ).toHaveProperty("error");
    expect(
      await saveNamedSqlProject("mysql", 1, { name: "Large", dump: "🧪".repeat(16001) }),
    ).toHaveProperty("error");
    expect(backend).not.toHaveBeenCalled();
  });

  it("persists an inert engine-specific dump under the authenticated owner", async () => {
    backend.mockResolvedValue(new Response(null, { status: 201 }));
    expect(
      await saveNamedSqlProject("postgresql", 2, { name: " Demo ", dump: "SELECT 1;" }),
    ).toEqual({ saved: true });
    expect(backend).toHaveBeenCalledWith(
      "fixture",
      "/rest/v1/risa_sql_projects?on_conflict=owner_id,engine,slot",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"owner_id":"' + owner + '"'),
      }),
    );
  });

  it("lists metadata and scopes load and delete to engine, slot and owner", async () => {
    backend.mockResolvedValueOnce(
      Response.json([
        { slot: 2, name: "Demo" },
        { slot: 11, name: "Invalid" },
      ]),
    );
    expect(await listNamedSqlProjects("mysql")).toEqual({
      projects: [{ slot: 2, name: "Demo" }],
    });
    backend.mockResolvedValueOnce(Response.json([{ dump: "SELECT 1;", name: "Demo" }]));
    expect(await loadNamedSqlProject("mysql", 2)).toEqual({
      dump: "SELECT 1;",
      name: "Demo",
    });
    backend.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await deleteNamedSqlProject("mysql", 2)).toEqual({ deleted: true });
    expect(backend).toHaveBeenLastCalledWith(
      "fixture",
      "/rest/v1/risa_sql_projects?owner_id=eq." + owner + "&engine=eq.mysql&slot=eq.2",
      { method: "DELETE" },
    );
  });

  it("rejects an unauthorised administrator request before reading storage", async () => {
    vi.mocked(requireAdminSession).mockRejectedValueOnce(new Error("Forbidden"));
    await expect(listNamedSqlProjects("sqlite")).rejects.toThrow("Forbidden");
    expect(backend).not.toHaveBeenCalled();
  });
});

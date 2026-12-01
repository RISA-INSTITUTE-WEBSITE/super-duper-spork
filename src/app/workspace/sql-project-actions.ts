"use server";

import { requireAdminSession } from "@/lib/risa-staff-session";
import { requestStudentBackend } from "@/lib/student-auth-api";

function validDump(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 2000;
}

export async function saveSqlProject(dump: string) {
  const { token, identity } = await requireAdminSession();
  if (!validDump(dump)) {
    return { error: "Invalid or oversized SQL project." };
  }
  const response = await requestStudentBackend(
    token,
    "/rest/v1/risa_sql_project_backups?on_conflict=owner_id",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        owner_id: identity.id,
        dump,
        updated_at: new Date().toISOString(),
      }),
    },
  );
  return response?.ok ? { saved: true } : { error: "Cloud backup failed." };
}

export async function loadSqlProject() {
  const { token, identity } = await requireAdminSession();
  const response = await requestStudentBackend(
    token,
    "/rest/v1/risa_sql_project_backups?select=dump&owner_id=eq." +
      encodeURIComponent(identity.id),
  );
  if (!response?.ok) {
    return { error: "Cloud backup could not be read." };
  }
  const rows = await response.json();
  const dump: unknown = rows[0]?.dump;
  return validDump(dump) ? { dump } : { error: "No valid cloud backup exists." };
}

export async function deleteSqlProject() {
  const { token, identity } = await requireAdminSession();
  const response = await requestStudentBackend(
    token,
    "/rest/v1/risa_sql_project_backups?owner_id=eq." + encodeURIComponent(identity.id),
    { method: "DELETE" },
  );
  return response?.ok
    ? { deleted: true }
    : { error: "Cloud backup could not be deleted." };
}

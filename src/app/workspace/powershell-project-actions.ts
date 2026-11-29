"use server";

import { validProject, type ProjectScript } from "@/lib/risa-powershell-project";
import { requireAdminSession } from "@/lib/risa-staff-session";
import { requestStudentBackend } from "@/lib/student-auth-api";

const table = "/rest/v1/risa_powershell_projects";

export async function loadCloudPowerShellProject() {
  const { token, identity } = await requireAdminSession();
  const response = await requestStudentBackend(
    token,
    table +
      "?select=scripts,updated_at&owner_id=eq." +
      encodeURIComponent(identity.id) +
      "&limit=1",
  );
  if (!response?.ok) {
    return { error: "Cloud project could not be loaded." };
  }
  try {
    const rows = await response.json();
    const scripts: unknown = rows[0]?.scripts ?? [];
    return validProject(scripts)
      ? {
          scripts,
          revision:
            typeof rows[0]?.updated_at === "string" ? String(rows[0].updated_at) : null,
        }
      : { error: "Invalid cloud project." };
  } catch {
    return { error: "Cloud project could not be read." };
  }
}

export async function saveCloudPowerShellProject(scripts: ProjectScript[]) {
  const { token, identity } = await requireAdminSession();
  if (!validProject(scripts)) {
    return { error: "Invalid project." };
  }
  const response = await requestStudentBackend(token, table + "?on_conflict=owner_id", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      owner_id: identity.id,
      scripts,
      updated_at: new Date().toISOString(),
    }),
  });
  return response?.ok ? { saved: true } : { error: "Cloud backup failed." };
}

function validRevision(expected: string | null) {
  return (
    expected === null ||
    (typeof expected === "string" && Number.isFinite(Date.parse(expected)))
  );
}

function syncResponse(rows: { updated_at?: unknown }[]) {
  return rows.length === 1 && typeof rows[0].updated_at === "string"
    ? { revision: String(rows[0].updated_at) }
    : { error: "Cloud project changed on another device. Sync stopped." };
}

export async function syncCloudPowerShellProject(
  scripts: ProjectScript[],
  expected: string | null,
) {
  const { token, identity } = await requireAdminSession();
  if (!validProject(scripts) || !validRevision(expected)) {
    return { error: "Invalid synchronization request." };
  }
  const updated = new Date().toISOString();
  const path =
    expected === null
      ? table
      : table +
        "?owner_id=eq." +
        encodeURIComponent(identity.id) +
        "&updated_at=eq." +
        encodeURIComponent(expected);
  const response = await requestStudentBackend(token, path, {
    method: expected === null ? "POST" : "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(
      expected === null
        ? { owner_id: identity.id, scripts, updated_at: updated }
        : { scripts, updated_at: updated },
    ),
  });
  if (!response?.ok) {
    return {
      error: "Sync stopped. Cloud project may have changed; restore or back up manually.",
    };
  }
  try {
    const rows = await response.json();
    return syncResponse(rows);
  } catch {
    return { error: "Cloud sync response could not be verified." };
  }
}

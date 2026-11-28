"use server";

import { validProject, type ProjectScript } from "@/lib/risa-powershell-project";
import { requireAdminSession } from "@/lib/risa-staff-session";
import { requestStudentBackend } from "@/lib/student-auth-api";

const table = "/rest/v1/risa_powershell_projects";

export async function loadCloudPowerShellProject() {
  const { token, identity } = await requireAdminSession();
  const response = await requestStudentBackend(
    token,
    table + "?select=scripts&owner_id=eq." + encodeURIComponent(identity.id) + "&limit=1",
  );
  if (!response?.ok) {
    return { error: "Cloud project could not be loaded." };
  }
  try {
    const rows = await response.json();
    const scripts: unknown = rows[0]?.scripts ?? [];
    return validProject(scripts) ? { scripts } : { error: "Invalid cloud project." };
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

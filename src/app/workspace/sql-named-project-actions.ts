"use server";

import { requireAdminSession } from "@/lib/risa-staff-session";
import { requestStudentBackend } from "@/lib/student-auth-api";

type Engine = "sqlite" | "postgresql" | "mysql";

function validEngine(engine: unknown): engine is Engine {
  return engine === "sqlite" || engine === "postgresql" || engine === "mysql";
}

function validSlot(slot: unknown): slot is number {
  return typeof slot === "number" && Number.isInteger(slot) && slot >= 1 && slot <= 10;
}

function validDump(dump: unknown, engine: Engine): dump is string {
  return (
    typeof dump === "string" &&
    dump.trim().length > 0 &&
    Buffer.byteLength(dump, "utf8") <= (engine === "sqlite" ? 8000 : 64000)
  );
}

function validProjectName(name: unknown): name is string {
  return typeof name === "string" && name.trim().length > 0 && name.length <= 80;
}

function projectFilter(owner: string, engine: Engine, slot?: number) {
  return (
    "/rest/v1/risa_sql_projects?owner_id=eq." +
    encodeURIComponent(owner) +
    "&engine=eq." +
    engine +
    (slot === undefined ? "" : "&slot=eq." + slot)
  );
}

export async function listNamedSqlProjects(engine: Engine) {
  const { token, identity } = await requireAdminSession();
  if (!validEngine(engine)) {
    return { error: "Invalid engine." };
  }
  const response = await requestStudentBackend(
    token,
    projectFilter(identity.id, engine) + "&select=slot,name,updated_at&order=slot.asc",
  );
  if (!response?.ok) {
    return { error: "Project list unavailable." };
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    return { error: "Invalid project response." };
  }
  return {
    projects: data
      .filter((row) => row && validSlot(row.slot) && typeof row.name === "string")
      .map((row) => ({ slot: row.slot as number, name: row.name as string })),
  };
}

export async function saveNamedSqlProject(
  engine: Engine,
  slot: number,
  project: { name: string; dump: string },
) {
  const { token, identity } = await requireAdminSession();
  if (!project || typeof project !== "object") {
    return { error: "Invalid project." };
  }
  const { name, dump } = project;
  if (!validEngine(engine) || !validSlot(slot) || !validDump(dump, engine)) {
    return { error: "Invalid or oversized SQL project." };
  }
  if (!validProjectName(name)) {
    return { error: "Enter a project name (1–80 characters)." };
  }
  const response = await requestStudentBackend(
    token,
    "/rest/v1/risa_sql_projects?on_conflict=owner_id,engine,slot",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        owner_id: identity.id,
        engine,
        slot,
        name: name.trim(),
        dump,
        updated_at: new Date().toISOString(),
      }),
    },
  );
  return response?.ok ? { saved: true } : { error: "Cloud backup failed." };
}

export async function loadNamedSqlProject(engine: Engine, slot: number) {
  const { token, identity } = await requireAdminSession();
  if (!validEngine(engine) || !validSlot(slot)) {
    return { error: "Invalid project slot." };
  }
  const response = await requestStudentBackend(
    token,
    projectFilter(identity.id, engine, slot) + "&select=dump,name",
  );
  if (!response?.ok) {
    return { error: "Cloud backup could not be read." };
  }
  const data: unknown = await response.json();
  const row = Array.isArray(data) ? data[0] : null;
  return validDump(row?.dump, engine) && typeof row.name === "string"
    ? { dump: row.dump, name: row.name as string }
    : { error: "No valid cloud backup exists in this slot." };
}

export async function deleteNamedSqlProject(engine: Engine, slot: number) {
  const { token, identity } = await requireAdminSession();
  if (!validEngine(engine) || !validSlot(slot)) {
    return { error: "Invalid project slot." };
  }
  const response = await requestStudentBackend(
    token,
    projectFilter(identity.id, engine, slot),
    {
      method: "DELETE",
    },
  );
  return response?.ok
    ? { deleted: true }
    : { error: "Cloud backup could not be deleted." };
}

function revisionFilter(owner: string, engine: Engine, slot: number) {
  return projectFilter(owner, engine, slot).replace(
    "risa_sql_projects?",
    "risa_sql_project_revisions?",
  );
}

export async function listSqlRevisions(engine: Engine, slot: number) {
  const { token, identity } = await requireAdminSession();
  if (!validEngine(engine) || !validSlot(slot)) {
    return { error: "Invalid slot." };
  }
  const response = await requestStudentBackend(
    token,
    revisionFilter(identity.id, engine, slot) +
      "&select=id,name,saved_at&order=id.desc&limit=5",
  );
  if (!response?.ok) {
    return { error: "Revision history unavailable." };
  }
  const rows: unknown = await response.json();
  return Array.isArray(rows)
    ? { revisions: rows as { id: number; name: string; saved_at: string }[] }
    : { error: "Invalid revision response." };
}

function validRevisionId(id: number) {
  return Number.isSafeInteger(id) && id > 0;
}

export async function loadSqlRevision(engine: Engine, slot: number, id: number) {
  const { token, identity } = await requireAdminSession();
  if (!validEngine(engine) || !validSlot(slot) || !validRevisionId(id)) {
    return { error: "Invalid revision." };
  }
  const response = await requestStudentBackend(
    token,
    revisionFilter(identity.id, engine, slot) + "&id=eq." + id + "&select=dump,name",
  );
  if (!response?.ok) {
    return { error: "Revision unavailable." };
  }
  const rows: unknown = await response.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  return validDump(row?.dump, engine) && typeof row.name === "string"
    ? { dump: row.dump, name: row.name as string }
    : { error: "Revision unavailable." };
}

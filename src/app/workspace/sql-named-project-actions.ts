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

function validDump(dump: unknown): dump is string {
  return (
    typeof dump === "string" &&
    dump.trim().length > 0 &&
    Buffer.byteLength(dump, "utf8") <= 16000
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
  if (!validEngine(engine) || !validSlot(slot) || !validDump(dump)) {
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
  return validDump(row?.dump) && typeof row.name === "string"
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

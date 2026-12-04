import { listRisaAuthFactors, requestStudentBackend } from "./student-auth-api";

export type AssuranceLevel = "aal1" | "aal2" | "unknown";

/** Only call after the provider has verified the exact bearer and identity. */
export function verifiedTokenAssurance(token: string, verifiedUserId: string): AssuranceLevel {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) {
      return "unknown";
    }
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (claims.sub !== verifiedUserId || typeof claims.exp !== "number" || claims.exp <= Date.now() / 1000) {
      return "unknown";
    }
    return claims.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "unknown";
  }
}

export type AuditOperation = "INSERT" | "UPDATE" | "DELETE";

export type AuditEvent = {
  id: number;
  occurred_at: string;
  actor_id: string;
  resource: string;
  operation: AuditOperation;
};

function isAuditEvent(value: unknown): value is AuditEvent {
  if (!value || typeof value !== "object") {
    return false;
  }
  const row = value as Partial<AuditEvent>;
  return Number.isSafeInteger(row.id) && typeof row.occurred_at === "string" &&
    typeof row.actor_id === "string" && typeof row.resource === "string" &&
    ["INSERT", "UPDATE", "DELETE"].includes(row.operation ?? "");
}

/** Never fetch resource_keys, which may include learner identifiers. */
export async function readAdminAudit(token: string, before?: string) {
  const cursor = before && /^[1-9]\d{0,14}$/.test(before) ? "&id=lt." + before : "";
  const response = await requestStudentBackend(token,
    "/rest/v1/risa_admin_audit_events?select=id,occurred_at,actor_id,resource,operation&order=id.desc&limit=51" + cursor);
  if (!response?.ok) {
    return null;
  }
  try {
    const rows: unknown = await response.json();
    if (!Array.isArray(rows) || !rows.every(isAuditEvent)) {
      return null;
    }
    return { events: rows.slice(0, 50), next: rows.length > 50 ? String(rows[49].id) : null };
  } catch {
    return null;
  }
}

export async function readOperationalEvidence(token: string) {
  const start = performance.now();
  const [factors, audit, catalogue] = await Promise.all([
    listRisaAuthFactors(token),
    requestStudentBackend(token, "/rest/v1/risa_admin_audit_events?select=id&limit=1"),
    requestStudentBackend(token, "/rest/v1/risa_programmes?select=slug&limit=1"),
  ]);
  return {
    auth: factors !== null,
    audit: audit?.ok === true,
    catalogue: catalogue?.ok === true,
    elapsedMs: Math.round(performance.now() - start),
    verifiedFactors: factors?.filter((factor) => factor.status === "verified").length ?? null,
    sampledAt: new Date().toISOString(),
  };
}

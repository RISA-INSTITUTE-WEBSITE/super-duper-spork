import { describe, expect, it } from "vitest";

import { buildSqlProgram, sqlInputLimit } from "@/lib/risa-sql-terminal";

describe("SQL terminal program", () => {
  it("rejects blank and excessive input", () => {
    expect(buildSqlProgram("  ")).toBe("");
    expect(buildSqlProgram("x".repeat(sqlInputLimit + 1))).toBe("");
  });

  it("quotes SQL and keeps it separate from the Python program", () => {
    const source = "SELECT 'a; b', '🧪'; -- \"quoted\"";
    const program = buildSqlProgram(source);
    const call = program.split("\n").at(-2);
    expect(call).toContain("_sql_base64.b64decode(");
    const literal = /b64decode\("([A-Za-z0-9+/=]+)"\)/.exec(call ?? "")?.[1];
    expect(Buffer.from(literal ?? "", "base64").toString("utf8")).toBe(source);
    expect(program).toContain("sqlite3");
    expect(program).toContain("SQLITE_ATTACH");
  });

  it("keeps the largest encoded source within the runtime transport limit", () => {
    const program = buildSqlProgram("x".repeat(sqlInputLimit), "restore");
    expect(program.length).toBeGreaterThan(0);
    expect(program.length).toBeLessThanOrEqual(20000);
    expect(buildSqlProgram("🧪".repeat(sqlInputLimit))).toBe("");
  });
});

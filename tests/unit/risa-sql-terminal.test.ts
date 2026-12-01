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
    expect(call).toContain("_sql_json.loads(");
    const literal = call?.slice(call.indexOf("_sql_json.loads(") + 16, -11);
    expect(JSON.parse(JSON.parse(literal ?? ""))).toBe(source);
    expect(program).toContain("sqlite3");
    expect(program).toContain("SQLITE_ATTACH");
  });

  it("keeps the largest encoded source within the runtime transport limit", () => {
    expect(buildSqlProgram("\u0001".repeat(sqlInputLimit)).length).toBeLessThanOrEqual(
      20000,
    );
  });
});

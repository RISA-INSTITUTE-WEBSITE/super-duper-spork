import { describe, expect, it } from "vitest";
import {
  buildSelect,
  buildTable,
  buildJoin,
  checkScalar,
  migrationScript,
} from "@/lib/risa-sql-ide";
import type { SqlTable } from "@/lib/risa-sql-studio";

describe("database IDE generators", () => {
  const spec = {
    table: "students",
    column: "score",
    filter: "name",
    value: "O'Reilly",
    order: "score",
    descending: true,
    limit: 25,
  };
  it("builds bounded dialect-specific queries", () => {
    expect(buildSelect(spec, "sqlite")).toBe(
      'SELECT "score"\nFROM "students"\nWHERE "name" = \'O\'\'Reilly\'\nORDER BY "score" DESC\nLIMIT 25;',
    );
    expect(buildSelect(spec, "mysql")).toContain("CONVERT(0x");
    expect(buildSelect(spec, "postgresql")).toContain("convert_from(decode(");
    expect(buildSelect({ ...spec, limit: 999 }, "sqlite")).toContain("LIMIT 500");
    expect(buildSelect({ ...spec, table: "" }, "sqlite")).toBe("");
  });
  it("builds valid table definitions and rejects duplicates", () => {
    const fields = [
      { name: "id", type: "INTEGER", primary: true },
      { name: "name", type: "VARCHAR(100)", primary: false },
    ];
    expect(buildTable("test", fields, "mysql")).toContain("PRIMARY KEY (`id`)");
    expect(buildTable("test", [fields[0], fields[0]], "sqlite")).toBe("");
    expect(
      buildTable("test", [{ name: "x", type: "unknown", primary: false }], "sqlite"),
    ).toBe("");
  });
  it("suggests joins only for known relationships", () => {
    const a: SqlTable = {
      name: "students",
      kind: "table",
      columns: [["id", "INTEGER", 1]],
      foreign: [],
    };
    const b: SqlTable = {
      name: "marks",
      kind: "table",
      columns: [["student", "INTEGER", 0]],
      foreign: [["student", "students", "id"]],
    };
    expect(buildJoin(b, [a, b], "sqlite")).toContain('a."student" = b."id"');
    expect(buildJoin(b, [b], "sqlite")).toBe("");
  });
  it("asserts one scalar and prepares reviewable migrations", () => {
    expect(checkScalar([{ columns: ["count"], rows: [["3"]] }], "3")).toBe(true);
    expect(checkScalar([{ columns: ["count"], rows: [["3"]], clipped: true }], "3")).toBe(
      false,
    );
    expect(checkScalar([{ message: "SQL error" }], "3")).toBe(false);
    expect(
      migrationScript("001", "CREATE TABLE demo(id INT)", {
        direction: "up",
        engine: "sqlite",
      }),
    ).toContain("INSERT INTO risa_migrations");
    expect(
      migrationScript("001", "DROP TABLE demo", { direction: "down", engine: "mysql" }),
    ).not.toContain("BEGIN;");
    expect(
      migrationScript("bad'", "SELECT 1", { direction: "up", engine: "sqlite" }),
    ).toBe("");
  });
});

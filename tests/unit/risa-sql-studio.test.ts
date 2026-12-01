import { describe, expect, it } from "vitest";

import {
  completeSql,
  highlightSql,
  parseSqlResponse,
  quoteSqlIdentifier,
  resultCsv,
  sqlCompletions,
  sqlResultText,
} from "@/lib/risa-sql-studio";
import {
  isNativeSqlEngine,
  nativeSqlArguments,
  nativeSqlOwner,
  validNativeQuery,
} from "@/lib/risa-native-sql";

describe("SQL studio", () => {
  const schema = [
    {
      name: "students",
      kind: "table",
      columns: [["score", "INTEGER", 0]] as [string, string, number][],
      foreign: [],
    },
  ];

  it("uses actual schema metadata for completion", () => {
    expect(sqlCompletions("SELECT sco", 10, schema)).toContain("score");
    expect(sqlCompletions("SELECT ", 7, schema)).toEqual([]);
    expect(completeSql("SELECT sco", 10, "score")).toBe("SELECT score");
    expect(completeSql("SELECT a", 8, 'a"b')).toBe('SELECT "a""b"');
    expect(quoteSqlIdentifier('a"b')).toBe('"a""b"');
  });

  it("highlights keywords without confusing quoted text or comments", () => {
    expect(highlightSql("SELECT 'FROM', 2 -- comment").map((token) => token.kind)).toEqual([
      "keyword",
      "plain",
      "string",
      "plain",
      "number",
      "plain",
      "comment",
    ]);
  });

  it("handles structured responses and safely exports displayed cells", () => {
    expect(parseSqlResponse("Starting runtime")).toBeNull();
    expect(parseSqlResponse("RISA_SQL_RESULT:bad")).toBeNull();
    expect(parseSqlResponse('RISA_SQL_RESULT:{"results":[],"schema":[]}')).toEqual({
      results: [],
      schema: [],
    });
    const result = { columns: ["name"], rows: [["=1+1"], ['a"b']] };
    expect(resultCsv(result)).toBe('"name"\r\n"\'=1+1"\r\n"a""b"');
    expect(sqlResultText(result)).toContain("2 rows");
    expect(sqlResultText({ message: "Done" })).toBe("Done");
    expect(resultCsv({ message: "Done" })).toBe("");
  });
});

describe("native SQL sandbox", () => {
  it("scopes sessions to the engine and keeps query text in a literal argument", () => {
    expect(isNativeSqlEngine("mysql")).toBe(true);
    expect(isNativeSqlEngine("postgresql")).toBe(true);
    expect(isNativeSqlEngine("sqlite")).toBe(false);
    expect(nativeSqlOwner("abc", "mysql")).not.toBe(nativeSqlOwner("abc", "postgresql"));
    const query = "SELECT '$1';";
    for (const engine of ["mysql", "postgresql"] as const) {
      const args = nativeSqlArguments(engine, query);
      expect(args.at(-1)).toBe(query);
      expect(args[0]).not.toContain(query);
      expect(args[0]).toContain('"$1"');
    }
    expect(validNativeQuery("\\! id")).toBe(false);
    expect(validNativeQuery("x".repeat(4001))).toBe(false);
    expect(validNativeQuery("")).toBe(false);
    expect(validNativeQuery("SELECT 1")).toBe(true);
    expect(() => nativeSqlArguments("postgresql", "\\q")).toThrow();
  });
});

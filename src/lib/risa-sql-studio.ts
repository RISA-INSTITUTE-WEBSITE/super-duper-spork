export type SqlResult = {
  message?: string;
  columns?: string[];
  rows?: string[][];
  clipped?: boolean;
};

export type SqlTable = {
  name: string;
  kind: string;
  columns: [string, string, number][];
  foreign: [string, string, string | null][];
};

export type SqlResponse = {
  results: SqlResult[];
  schema: SqlTable[];
  project?: string;
  elapsedMs?: number;
  transaction?: string;
  schemaFresh?: boolean;
};

const marker = "RISA_SQL_RESULT:";
const keywords =
  "SELECT FROM WHERE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE DROP ALTER JOIN INNER LEFT RIGHT ON GROUP BY HAVING ORDER ASC DESC LIMIT OFFSET DISTINCT AS UNION ALL NULL IS NOT AND OR LIKE BETWEEN IN EXISTS COUNT SUM AVG MIN MAX BEGIN COMMIT ROLLBACK PRIMARY KEY FOREIGN REFERENCES UNIQUE CHECK DEFAULT INDEX VIEW WITH RECURSIVE EXPLAIN PRAGMA".split(
    " ",
  );

export function parseSqlResponse(output: string): SqlResponse | null {
  if (!output.startsWith(marker) || output.length > 20_000) {
    return null;
  }
  try {
    const result = JSON.parse(output.slice(marker.length)) as SqlResponse;
    return Array.isArray(result.results) && Array.isArray(result.schema) ? result : null;
  } catch {
    return null;
  }
}

export function sqlResultText(result: SqlResult): string {
  if (!result.columns || !result.rows) {
    return result.message ?? "";
  }
  return [
    result.columns.join(" | "),
    ...result.rows.map((row) => row.join(" | ")),
    result.clipped ? "Rows limited" : result.rows.length + " rows",
  ].join("\n");
}

export function sqlCompletions(source: string, cursor: number, schema: SqlTable[]) {
  const prefix = /[a-zA-Z_][a-zA-Z_0-9]*$/.exec(source.slice(0, cursor))?.[0] ?? "";
  if (!prefix) {
    return [];
  }
  const candidates = [
    ...schema.flatMap((table) => [
      table.name,
      ...table.columns.map((column) => column[0]),
    ]),
    ...keywords,
  ];
  return [...new Set(candidates)]
    .filter(
      (word) => word.toLowerCase().startsWith(prefix.toLowerCase()) && word !== prefix,
    )
    .slice(0, 10);
}

export function completeSql(
  source: string,
  cursor: number,
  completion: string | { word: string; engine: string },
) {
  const { word, engine } =
    typeof completion === "string" ? { word: completion, engine: "sqlite" } : completion;
  const before = source.slice(0, cursor).replace(/[a-zA-Z_][a-zA-Z_0-9]*$/, "");
  const identifier = /^[A-Za-z_][A-Za-z_0-9]*$/.test(word)
    ? word
    : quoteSqlIdentifier(word, engine);
  return before + identifier + source.slice(cursor);
}

export function highlightSql(source: string) {
  const pattern =
    /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z_0-9]*\b)/g;
  return source
    .split(pattern)
    .filter(Boolean)
    .map((text) => ({
      text,
      kind: sqlTokenKind(text),
    }));
}

function sqlTokenKind(text: string) {
  if (text.startsWith("--") || text.startsWith("/*")) {
    return "comment";
  }
  if (text.startsWith("'") || text.startsWith('"')) {
    return "string";
  }
  if (/^\d/.test(text)) {
    return "number";
  }
  return keywords.includes(text.toUpperCase()) ? "keyword" : "plain";
}

function csvCell(value: string) {
  // Prevent spreadsheet formula interpretation when opening untrusted text.
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function resultCsv(result: SqlResult): string {
  if (!result.columns || !result.rows) {
    return "";
  }
  return [result.columns, ...result.rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

export function quoteSqlIdentifier(value: string, engine = "sqlite") {
  const quote = engine === "mysql" ? "`" : '"';
  return quote + value.replaceAll(quote, quote + quote) + quote;
}

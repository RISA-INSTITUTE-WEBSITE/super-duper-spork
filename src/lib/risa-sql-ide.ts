import { quoteSqlIdentifier, type SqlResult, type SqlTable } from "./risa-sql-studio";

export type SqlEngine = "sqlite" | "postgresql" | "mysql";
export type SelectSpec = {
  table: string;
  column: string;
  filter: string;
  value: string;
  order: string;
  descending: boolean;
  limit: number;
};

function sqlLiteral(value: string, engine: SqlEngine) {
  if (!value) {
    return "''";
  }
  const hex = Array.from(new TextEncoder().encode(value), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  if (engine === "mysql") {
    return "CONVERT(0x" + hex + " USING utf8mb4)";
  }
  if (engine === "postgresql") {
    return "convert_from(decode('" + hex + "','hex'),'UTF8')";
  }
  return "'" + value.replaceAll("'", "''") + "'";
}

export function buildSelect(spec: SelectSpec, engine: SqlEngine) {
  if (!spec.table) {
    return "";
  }
  const q = (identifier: string) => quoteSqlIdentifier(identifier, engine);
  const column = spec.column ? q(spec.column) : "*";
  const literal = sqlLiteral(spec.value, engine);
  const clauses = ["SELECT " + column, "FROM " + q(spec.table)];
  if (spec.filter) {
    clauses.push("WHERE " + q(spec.filter) + " = " + literal);
  }
  if (spec.order) {
    clauses.push("ORDER BY " + q(spec.order) + (spec.descending ? " DESC" : " ASC"));
  }
  clauses.push("LIMIT " + Math.max(1, Math.min(500, Math.trunc(spec.limit) || 50)));
  return clauses.join("\n") + ";";
}

export function buildTable(
  name: string,
  fields: { name: string; type: string; primary: boolean }[],
  engine: SqlEngine,
) {
  const allowed = [
    "INTEGER",
    "TEXT",
    "REAL",
    "DECIMAL(12,2)",
    "VARCHAR(100)",
    "DATE",
    "BOOLEAN",
  ];
  if (
    !name.trim() ||
    fields.length === 0 ||
    fields.length > 20 ||
    fields.some((f) => !f.name.trim() || !allowed.includes(f.type))
  ) {
    return "";
  }
  if (new Set(fields.map((f) => f.name.toLowerCase())).size !== fields.length) {
    return "";
  }
  const q = (identifier: string) => quoteSqlIdentifier(identifier, engine);
  const columns = fields.map((field) => q(field.name) + " " + field.type);
  const primary = fields.filter((field) => field.primary).map((field) => q(field.name));
  if (primary.length) {
    columns.push("PRIMARY KEY (" + primary.join(", ") + ")");
  }
  return "CREATE TABLE " + q(name) + " (\n  " + columns.join(",\n  ") + "\n);";
}

export function buildJoin(table: SqlTable, schema: SqlTable[], engine: SqlEngine) {
  const fk = table.foreign.find(([, target]) =>
    schema.some((item) => item.name === target),
  );
  if (!fk) {
    return "";
  }
  const [from, target, column] = fk;
  const key =
    column ||
    schema.find((item) => item.name === target)?.columns.find((c) => c[2] > 0)?.[0];
  if (!key) {
    return "";
  }
  const q = (identifier: string) => quoteSqlIdentifier(identifier, engine);
  return (
    "SELECT a.*, b.*\nFROM " +
    q(table.name) +
    " AS a\nJOIN " +
    q(target) +
    " AS b ON a." +
    q(from) +
    " = b." +
    q(key) +
    "\nLIMIT 50;"
  );
}

export function checkScalar(results: SqlResult[], expected: string) {
  if (results.length !== 1 || results[0].clipped) {
    return false;
  }
  const result = results[0];
  return Boolean(
    result.columns?.length === 1 &&
    result.rows?.length === 1 &&
    result.rows[0][0] === expected,
  );
}

export function migrationScript(
  id: string,
  source: string,
  options: { direction: "up" | "down"; engine: SqlEngine },
) {
  const { direction, engine } = options;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || !source.trim()) {
    return "";
  }
  const sql = source.trim().replace(/;?$/, ";");
  const ledger =
    "CREATE TABLE IF NOT EXISTS risa_migrations (version VARCHAR(64) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);";
  const operation =
    direction === "up"
      ? "INSERT INTO risa_migrations(version) VALUES ('" + id + "');"
      : "DELETE FROM risa_migrations WHERE version = '" + id + "';";
  const statements = [ledger, sql, operation];
  return engine === "mysql"
    ? statements.join("\n")
    : ["BEGIN;", ...statements, "COMMIT;"].join("\n");
}

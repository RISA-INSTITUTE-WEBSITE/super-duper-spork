"use client";

import { useState } from "react";
import {
  buildJoin,
  buildSelect,
  buildTable,
  checkScalar,
  migrationScript,
  type SqlEngine,
} from "@/lib/risa-sql-ide";
import type { SqlResponse, SqlTable } from "@/lib/risa-sql-studio";
import { downloadSqlFile, sqlButton } from "./risa-sql-studio-tools";

const fieldClass = "w-full rounded border border-slate-300 p-2 text-sm";
type ToolsProps = {
  engine: SqlEngine;
  schema: SqlTable[];
  source: string;
  response: SqlResponse | null;
  onSource: (sql: string) => void;
  busy: boolean;
};

function ColumnSelect({
  columns,
  value,
  label,
  onChange,
}: {
  columns: string[];
  value: string;
  label: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="text-xs">
      {label}
      <select
        aria-label={label}
        className={fieldClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">None / all</option>
        {columns.map((column) => (
          <option key={column}>{column}</option>
        ))}
      </select>
    </label>
  );
}

function QueryBuilder({
  schema,
  engine,
  onSource,
}: Pick<ToolsProps, "schema" | "engine" | "onSource">) {
  const [table, setTable] = useState("");
  const [column, setColumn] = useState("");
  const [filter, setFilter] = useState("");
  const [value, setValue] = useState("");
  const [order, setOrder] = useState("");
  const [descending, setDescending] = useState(false);
  const [limit, setLimit] = useState(50);
  const selected = schema.find((item) => item.name === table);
  const columns = selected?.columns.map((item) => item[0]) ?? [];
  const sql = buildSelect(
    { table, column, filter, value, order, descending, limit },
    engine,
  );
  return (
    <details className="rounded border border-slate-200 p-3">
      <summary className="font-semibold">Visual query builder</summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="text-xs">
          Table
          <select
            aria-label="Table"
            className={fieldClass}
            value={table}
            onChange={(e) => {
              setTable(e.target.value);
              setColumn("");
              setFilter("");
              setOrder("");
            }}
          >
            <option value="">Choose table</option>
            {schema.map((item) => (
              <option key={item.name}>{item.name}</option>
            ))}
          </select>
        </label>
        <ColumnSelect
          columns={columns}
          value={column}
          label="Select column"
          onChange={setColumn}
        />
        <ColumnSelect
          columns={columns}
          value={filter}
          label="Filter column (equals)"
          onChange={setFilter}
        />
        <label className="text-xs">
          Filter value
          <input
            className={fieldClass}
            value={value}
            maxLength={200}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <ColumnSelect
          columns={columns}
          value={order}
          label="Order by"
          onChange={setOrder}
        />
        <label className="text-xs">
          Limit
          <input
            type="number"
            min={1}
            max={500}
            className={fieldClass}
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          />
        </label>
        <label className="text-xs">
          <input
            type="checkbox"
            checked={descending}
            onChange={(e) => setDescending(e.target.checked)}
          />{" "}
          Descending
        </label>
      </div>
      <button
        type="button"
        className={sqlButton}
        disabled={!selected}
        onClick={() => onSource(sql)}
      >
        Generate SELECT
      </button>
      {selected && (
        <button
          type="button"
          className={sqlButton}
          disabled={!buildJoin(selected, schema, engine)}
          onClick={() => onSource(buildJoin(selected, schema, engine))}
        >
          Suggest foreign-key join
        </button>
      )}
    </details>
  );
}

function SchemaDiagram({ schema }: { schema: SqlTable[] }) {
  const [focus, setFocus] = useState("");
  const tables = schema.slice(0, 12);
  const width = 660;
  const positions = tables.map((_, i) => ({
    x: 12 + (i % 3) * 220,
    y: 12 + Math.floor(i / 3) * 132,
  }));
  return (
    <details className="rounded border border-slate-200 p-3">
      <summary className="font-semibold">Graphical ER diagram</summary>
      <div className="overflow-auto">
        <svg
          role="img"
          aria-label="Table relationships diagram"
          viewBox={`0 0 ${width} ${Math.max(132, Math.ceil(tables.length / 3) * 132)}`}
          className="min-w-[600px] w-full"
        >
          {tables.flatMap((table, i) =>
            table.foreign.map(([, target], j) => {
              const k = tables.findIndex((item) => item.name === target);
              if (k < 0) {
                return null;
              }
              const a = positions[i],
                z = positions[k];
              return (
                <path
                  key={i + ":" + j}
                  d={`M ${a.x + 100} ${a.y + 60} L ${z.x + 100} ${z.y + 60}`}
                  stroke={
                    focus === table.name || focus === target ? "#15803d" : "#94a3b8"
                  }
                  strokeWidth="3"
                  fill="none"
                />
              );
            }),
          )}
          {tables.map((table, i) => {
            const p = positions[i];
            return (
              <g key={table.name}>
                <rect
                  x={p.x}
                  y={p.y}
                  width="196"
                  height="108"
                  rx="8"
                  fill="#f8fafc"
                  stroke={focus === table.name ? "#15803d" : "#94a3b8"}
                />
                <text
                  x={p.x + 9}
                  y={p.y + 18}
                  fontSize="12"
                  fontWeight="bold"
                  fill="#0f172a"
                >
                  {table.name.slice(0, 25)}
                </text>
                {table.columns.slice(0, 5).map(([name, , pk], j) => (
                  <text
                    key={j}
                    x={p.x + 9}
                    y={p.y + 34 + j * 14}
                    fontSize="10"
                    fill="#334155"
                  >
                    {(pk ? "PK " : "") + name.slice(0, 25)}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-1">
        {tables.map((table) => (
          <button
            key={table.name}
            type="button"
            className={sqlButton}
            onClick={() => setFocus(table.name)}
          >
            {table.name}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-600">
        First 12 objects and five displayed columns per object. Full columns remain in the
        schema explorer.
      </p>
    </details>
  );
}

function TableDesigner({ engine, onSource }: Pick<ToolsProps, "engine" | "onSource">) {
  const [name, setName] = useState("new_table");
  const [fields, setFields] = useState([
    { name: "id", type: "INTEGER", primary: true },
    { name: "description", type: "VARCHAR(100)", primary: false },
  ]);
  function update(index: number, patch: Partial<(typeof fields)[number]>) {
    setFields((previous) =>
      previous.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    );
  }
  const sql = buildTable(name, fields, engine);
  return (
    <details className="rounded border border-slate-200 p-3">
      <summary className="font-semibold">Table designer</summary>
      <label className="text-xs">
        Table name
        <input
          className={fieldClass}
          value={name}
          maxLength={64}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {fields.map((field, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 mt-2">
          <input
            aria-label={"Column " + (i + 1)}
            className={fieldClass}
            value={field.name}
            maxLength={64}
            onChange={(e) => update(i, { name: e.target.value })}
          />
          <select
            aria-label={"Type " + (i + 1)}
            className={fieldClass}
            value={field.type}
            onChange={(e) => update(i, { type: e.target.value })}
          >
            {[
              "INTEGER",
              "TEXT",
              "REAL",
              "DECIMAL(12,2)",
              "VARCHAR(100)",
              "DATE",
              "BOOLEAN",
            ].map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
          <label className="text-xs">
            <input
              type="checkbox"
              checked={field.primary}
              onChange={(e) => update(i, { primary: e.target.checked })}
            />{" "}
            Primary key
          </label>
          <button
            className={sqlButton}
            type="button"
            onClick={() => setFields((old) => old.filter((_, j) => j !== i))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className={sqlButton}
        disabled={fields.length >= 20}
        onClick={() =>
          setFields((old) => [
            ...old,
            { name: "column_" + (old.length + 1), type: "TEXT", primary: false },
          ])
        }
      >
        Add column
      </button>
      <button
        type="button"
        className={sqlButton}
        disabled={!sql}
        onClick={() => onSource(sql)}
      >
        Generate CREATE TABLE
      </button>
    </details>
  );
}

function ScriptTools({
  engine,
  source,
  onSource,
}: Pick<ToolsProps, "engine" | "source" | "onSource">) {
  const [id, setId] = useState("001");
  const [direction, setDirection] = useState<"up" | "down">("up");
  const [revisions, setRevisions] = useState<{ id: string; sql: string }[]>([]);
  return (
    <details className="rounded border border-slate-200 p-3">
      <summary className="font-semibold">Migration and script revisions</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          aria-label="Migration version"
          className={fieldClass}
          maxLength={64}
          value={id}
          onChange={(e) => setId(e.target.value)}
        />
        <select
          aria-label="Migration direction"
          value={direction}
          onChange={(e) => setDirection(e.target.value === "down" ? "down" : "up")}
          className={fieldClass}
        >
          <option value="up">Up migration</option>
          <option value="down">Down migration</option>
        </select>
        <button
          className={sqlButton}
          type="button"
          onClick={() => {
            const sql = migrationScript(id, source, { direction, engine });
            if (sql) {
              onSource(sql);
            }
          }}
        >
          Generate migration from editor
        </button>
        <button
          className={sqlButton}
          type="button"
          onClick={() => onSource("SELECT * FROM risa_migrations ORDER BY applied_at;")}
        >
          Inspect migration ledger
        </button>
        <button
          className={sqlButton}
          type="button"
          disabled={!source.trim()}
          onClick={() =>
            setRevisions((old) =>
              [{ id: new Date().toISOString(), sql: source }, ...old].slice(0, 20),
            )
          }
        >
          Checkpoint script
        </button>
        <button
          className={sqlButton}
          type="button"
          disabled={!revisions.length}
          onClick={() =>
            downloadSqlFile(
              engine + "-revisions.json",
              JSON.stringify(revisions, null, 2),
              "application/json",
            )
          }
        >
          Export revision history
        </button>
      </div>
      {revisions.map((rev, i) => (
        <button
          key={rev.id + i}
          type="button"
          className="block text-xs underline mt-1"
          onClick={() => onSource(rev.sql)}
        >
          {i + 1}. {rev.id} — {rev.sql.slice(0, 48)}
        </button>
      ))}
      <p className="text-xs text-slate-600">
        Review generated scripts before running. Down migrations require your reversal
        SQL. MySQL DDL may commit implicitly. Checkpoints are in-session and exportable.
      </p>
    </details>
  );
}

function Diagnostics({
  response,
  source,
  onSource,
}: Pick<ToolsProps, "response" | "source" | "onSource">) {
  const [expected, setExpected] = useState("");
  const [verdict, setVerdict] = useState("");
  return (
    <details className="rounded border border-slate-200 p-3">
      <summary className="font-semibold">Profiler, tests and debugging</summary>
      <p className="mt-2 text-sm">
        Engine time: {response?.elapsedMs ?? "—"} ms · Transaction:{" "}
        {response?.transaction ?? "unknown"}
      </p>
      <p className="text-xs">
        Run a single scalar query, then assert its exact displayed value.
      </p>
      <input
        aria-label="Expected scalar value"
        className={fieldClass}
        value={expected}
        onChange={(e) => {
          setExpected(e.target.value);
          setVerdict("");
        }}
      />
      <button
        type="button"
        className={sqlButton}
        disabled={!response}
        onClick={() =>
          setVerdict(
            checkScalar(response?.results ?? [], expected)
              ? "PASS: scalar matched"
              : "FAIL: expected exactly one matching scalar",
          )
        }
      >
        Assert last result
      </button>
      <p role="status" className="text-xs">
        {verdict}
      </p>
      <div className="flex flex-wrap gap-1">
        {["BEGIN;", "COMMIT;", "ROLLBACK;"].map((sql) => (
          <button
            key={sql}
            className={sqlButton}
            type="button"
            onClick={() => onSource(sql)}
          >
            {sql}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={sqlButton}
        onClick={() =>
          downloadSqlFile(
            "sql-diagnostics.json",
            JSON.stringify({ source, response }, null, 2),
            "application/json",
          )
        }
      >
        Export diagnostics
      </button>
    </details>
  );
}

export function SqlIdeTools({
  engine,
  schema,
  source,
  response,
  onSource,
  busy,
}: ToolsProps) {
  return (
    <fieldset
      disabled={busy}
      className="space-y-2 rounded-xl border border-slate-200 p-3"
    >
      <legend className="font-bold px-2">
        {engine === "sqlite" ? "SQLite" : engine === "mysql" ? "MySQL" : "PostgreSQL"}{" "}
        development tools
      </legend>
      <QueryBuilder engine={engine} schema={schema} onSource={onSource} />
      <SchemaDiagram schema={schema} />
      <TableDesigner engine={engine} onSource={onSource} />
      <ScriptTools engine={engine} source={source} onSource={onSource} />
      <Diagnostics response={response} source={source} onSource={onSource} />
    </fieldset>
  );
}

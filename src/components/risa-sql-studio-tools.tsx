"use client";

import { useState } from "react";

import {
  completeSql,
  highlightSql,
  quoteSqlIdentifier,
  resultCsv,
  sqlCompletions,
  type SqlResult,
  type SqlTable,
} from "@/lib/risa-sql-studio";

export const sqlButton =
  "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50";

export function downloadSqlFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const tokenColors = {
  keyword: "text-sky-300",
  string: "text-amber-200",
  number: "text-emerald-300",
  comment: "text-slate-400",
  plain: "text-white",
};

type EditorProps = {
  source: string;
  schema: SqlTable[];
  onChange: (value: string) => void;
  onRun: () => void;
  onRunSelection?: (query: string) => void;
  engine?: string;
  label?: string;
  maxLength?: number;
};

export function SqlEditor({
  source,
  schema,
  onChange,
  onRun,
  onRunSelection,
  engine = "sqlite",
  label = "SQL editor",
  maxLength = 8000,
}: EditorProps) {
  const [cursor, setCursor] = useState(0);
  const [end, setEnd] = useState(0);
  const selected = source.slice(cursor, end);
  const suggestions = sqlCompletions(source, cursor, schema);
  return (
    <div className="space-y-2">
      <label className="block text-sm font-bold">
        {label}
        <textarea
          value={source}
          onChange={(event) => {
            onChange(event.target.value);
            setCursor(event.target.selectionStart);
            setEnd(event.target.selectionEnd);
          }}
          onSelect={(event) => {
            setCursor(event.currentTarget.selectionStart);
            setEnd(event.currentTarget.selectionEnd);
          }}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              onRun();
            }
          }}
          maxLength={maxLength}
          rows={8}
          spellCheck={false}
          className="mt-2 w-full rounded-xl bg-slate-950 p-4 font-mono text-sm text-white"
        />
      </label>
      {onRunSelection && (
        <button
          type="button"
          className={sqlButton}
          disabled={!selected.trim()}
          onClick={() => onRunSelection(selected)}
        >
          Run selected SQL
        </button>
      )}
      <div
        aria-hidden="true"
        className="max-h-28 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-3 font-mono text-xs"
      >
        {highlightSql(source).map((token, index) => (
          <span
            key={index}
            className={tokenColors[token.kind as keyof typeof tokenColors]}
          >
            {token.text}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1" aria-label="SQL suggestions">
        {suggestions.map((word) => (
          <button
            key={word}
            type="button"
            className={sqlButton}
            onClick={() => onChange(completeSql(source, cursor, { word, engine }))}
          >
            {word}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SqlSchema({
  tables,
  onSelect,
  engine = "sqlite",
}: {
  tables: SqlTable[];
  engine?: string;
  onSelect: (sql: string) => void;
}) {
  return (
    <aside className="min-w-0 space-y-3 rounded-xl border border-slate-200 p-3">
      <h3 className="font-bold">Schema explorer</h3>
      {tables.length === 0 && (
        <p className="text-xs text-slate-500">Run SQL to inspect the database schema.</p>
      )}
      {tables.map((table) => (
        <details key={table.name} open>
          <summary className="break-all text-sm font-semibold">
            {table.name} ({table.kind})
          </summary>
          <button
            type="button"
            className="text-xs text-green-800 underline"
            onClick={() =>
              onSelect("SELECT * FROM " + quoteSqlIdentifier(table.name, engine) + ";")
            }
          >
            Preview rows
          </button>
          <ul className="mt-1 space-y-1 text-xs">
            {table.columns.map(([name, type, pk]) => (
              <li key={name} className="break-all">
                {pk > 0 ? "PK · " : ""}
                {name} · {type || "ANY"}
              </li>
            ))}
          </ul>
        </details>
      ))}
      <h3 className="border-t border-slate-200 pt-3 font-bold">Relationships</h3>
      <div className="space-y-2">
        {tables.flatMap((table) =>
          table.foreign.map(([from, target, to], index) => (
            <div
              key={table.name + index}
              className="rounded-lg border border-slate-300 bg-slate-50 p-2 text-xs"
            >
              <div className="break-all font-semibold">
                {table.name}.{from}
              </div>
              <div aria-hidden="true">↓ references</div>
              <div className="break-all font-semibold">
                {target}.{to ?? "primary key"}
              </div>
            </div>
          )),
        )}
      </div>
    </aside>
  );
}

export function SqlResultTable({ result }: { result: SqlResult }) {
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const [filter, setFilter] = useState("");
  const columns = result.columns ?? [];
  const rows = (result.rows ?? []).filter((row) =>
    row.some((value) => value.toLowerCase().includes(filter.toLowerCase())),
  );
  if (sort) {
    rows.sort((a, b) => {
      const order = a[sort.column].localeCompare(b[sort.column], undefined, {
        numeric: true,
      });
      return sort.descending ? -order : order;
    });
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Filter result rows"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter rows"
          className="min-w-0 rounded-lg border border-slate-300 px-2 py-1 text-sm"
        />
        <button
          type="button"
          className={sqlButton}
          onClick={() => downloadSqlFile("result.csv", resultCsv(result), "text/csv")}
        >
          Export CSV
        </button>
      </div>
      <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-100">
            <tr>
              {columns.map((name, index) => (
                <th key={index} className="whitespace-nowrap p-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSort({
                        column: index,
                        descending: sort?.column === index && !sort.descending,
                      })
                    }
                  >
                    {name} ↕
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-slate-200">
                {row.map((value, cell) => (
                  <td key={cell} className="whitespace-pre-wrap break-all p-2">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-600">
        {rows.length} displayed rows. CSV exports the original returned rows.
      </p>
    </div>
  );
}

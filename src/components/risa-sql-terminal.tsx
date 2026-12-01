"use client";

import { useRef, useState } from "react";

import { buildSqlProgram, sqlInputLimit } from "@/lib/risa-sql-terminal";
import { useBrowserPython } from "./use-browser-python";

const starter = "SELECT * FROM students WHERE score >= 70;";
const examples = [
  { label: "List tables", sql: "SELECT name FROM sqlite_schema WHERE type = 'table';" },
  { label: "Table structure", sql: "PRAGMA table_info(students);" },
  { label: "Aggregate", sql: "SELECT AVG(score) AS average_score FROM students;" },
  {
    label: "Transaction",
    sql: "BEGIN; UPDATE students SET score = 90 WHERE name = 'Ben'; SELECT * FROM students; ROLLBACK;",
  },
] as const;

const buttonStyle =
  "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50";

export function SqlTerminal() {
  const frame = useRef<HTMLIFrameElement>(null);
  const runtime = useBrowserPython(frame);
  const [source, setSource] = useState(starter);

  function run() {
    const program = buildSqlProgram(source);
    if (program) {
      runtime.run(program);
    }
  }

  return (
    <section aria-label="SQL Terminal" className="mt-6 space-y-4">
      <iframe
        key={runtime.generation}
        ref={frame}
        src="/python-sandbox.html"
        sandbox="allow-scripts"
        title="Isolated SQL runtime"
        onLoad={runtime.frameLoaded}
        hidden
      />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">RISA SQL Terminal</h2>
          <p className="text-sm text-slate-600">
            SQLite · private in-memory practice database
          </p>
        </div>
        <span role="status" aria-label="SQL runtime status" className="text-sm">
          {runtime.phase === "ready"
            ? "Runtime ready"
            : runtime.phase === "failed"
              ? "Runtime unavailable"
              : "Starting runtime…"}
        </span>
      </header>
      <div className="flex flex-wrap gap-2">
        {examples.map((example) => (
          <button
            key={example.label}
            type="button"
            className={buttonStyle}
            disabled={runtime.running}
            onClick={() => setSource(example.sql)}
          >
            {example.label}
          </button>
        ))}
      </div>
      <label className="block text-sm font-bold">
        SQL editor
        <textarea
          value={source}
          onChange={(event) => setSource(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              run();
            }
          }}
          maxLength={sqlInputLimit}
          rows={8}
          spellCheck={false}
          className="mt-2 w-full rounded-xl bg-slate-950 p-4 font-mono text-sm text-white"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-lg bg-[#286518] px-4 py-2 font-bold text-white disabled:opacity-50"
          disabled={runtime.running || !source.trim()}
          onClick={run}
        >
          Run SQL
        </button>
        <button
          type="button"
          className={buttonStyle}
          disabled={!runtime.running}
          onClick={() => runtime.stop("Execution stopped. Database discarded.")}
        >
          Stop
        </button>
        <button type="button" className={buttonStyle} onClick={runtime.clear}>
          Clear output
        </button>
        <button
          type="button"
          className={buttonStyle}
          onClick={() => {
            runtime.stop("Database reset. Run SQL to load the sample database.");
            setSource(starter);
          }}
        >
          Reset database
        </button>
      </div>
      <div>
        <h3 className="text-sm font-bold">Query results</h3>
        <pre
          aria-live="polite"
          className="mt-2 min-h-48 overflow-x-auto whitespace-pre-wrap rounded-xl bg-slate-950 p-4 font-mono text-sm text-green-200"
        >
          {runtime.output || "Run SQL to begin."}
        </pre>
      </div>
      <p className="text-xs text-slate-600">
        Changes persist while this workspace is open. Reset, Stop or reload discards
        the database. Results are limited to 50 rows per statement. Ctrl/⌘ + Enter
        runs the editor. Do not enter personal data or credentials.
      </p>
    </section>
  );
}

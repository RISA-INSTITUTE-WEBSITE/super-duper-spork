"use client";

import { useRef, useState } from "react";

import { buildSqlProgram, sqlInputLimit, type SqlMode } from "@/lib/risa-sql-terminal";
import { parseSqlResponse, sqlResultText, type SqlResponse } from "@/lib/risa-sql-studio";
import {
  downloadSqlFile,
  sqlButton,
  SqlEditor,
  SqlResultTable,
  SqlSchema,
} from "./risa-sql-studio-tools";
import { useBrowserPython } from "./use-browser-python";
import { NativeSqlPanel } from "./risa-native-sql-panel";
import { SqlCloudProjects } from "./risa-sql-cloud-projects";
import { SqlIdeTools } from "./risa-sql-ide-tools";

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

type FileToolsProps = {
  source: string;
  busy: boolean;
  project?: string;
  onRun: (source: string, mode: SqlMode) => void;
  onSource: (source: string) => void;
};

function SqlFiles({ source, busy, project, onRun, onSource }: FileToolsProps) {
  const [error, setError] = useState("");

  async function read(file: File | undefined, mode: "import" | "restore" | "script") {
    if (!file) {
      return;
    }
    if (file.size > 8000) {
      setError("File exceeds the 8 KB size limit.");
      return;
    }
    try {
      const text = await file.text();
      if (text.length > sqlInputLimit) {
        setError("File exceeds the SQL character limit.");
        return;
      }
      setError("");
      if (mode === "script") {
        onSource(text);
      } else if (mode === "import" || window.confirm("Replace the current database?")) {
        onRun(text, mode);
      }
    } catch {
      setError("Unable to read the file.");
    }
  }

  return (
    <details className="rounded-lg border border-slate-300 p-3">
      <summary className="cursor-pointer font-bold">Scripts, CSV and projects</summary>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={sqlButton}
          onClick={() => downloadSqlFile("query.sql", source, "text/plain")}
        >
          Save script
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={busy}
          onClick={() => onRun("", "save")}
        >
          Prepare project backup
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={busy || !project}
          onClick={() => downloadSqlFile("risa-project.sql", project ?? "", "text/plain")}
        >
          Download project
        </button>
      </div>
      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
        {(["script", "import", "restore"] as const).map((mode) => (
          <label key={mode} className="min-w-0 rounded-lg border border-slate-200 p-2">
            {mode === "script"
              ? "Open script"
              : mode === "import"
                ? "Import CSV"
                : "Restore project"}
            <input
              type="file"
              accept={mode === "import" ? ".csv,text/csv" : ".sql,text/plain"}
              disabled={busy}
              className="mt-1 w-full"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void read(file, mode);
              }}
            />
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-600">
        CSV creates csv_import (text columns). Download local SQL dump files or save a
        private cloud backup. Use fictional data only.
      </p>
      <SqlCloudProjects
        project={project}
        busy={busy}
        onRestore={(dump) => onRun(dump, "restore")}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </details>
  );
}

function SqlHistory({
  history,
  onSelect,
}: {
  history: string[];
  onSelect: (value: string) => void;
}) {
  return (
    <details className="rounded-lg border border-slate-300 p-3">
      <summary className="cursor-pointer font-bold">
        Query history ({history.length})
      </summary>
      <ul className="mt-2 max-h-48 space-y-1 overflow-auto">
        {history.map((query, index) => (
          <li key={index}>
            <button
              type="button"
              className="block w-full truncate text-left font-mono text-xs text-green-800 underline"
              onClick={() => onSelect(query)}
            >
              {query}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function SqlResults({
  output,
  error,
  response,
}: {
  output: string;
  error: string;
  response: SqlResponse | null;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <h3 className="text-sm font-bold">Query results</h3>
      <pre
        aria-live="polite"
        className="min-h-32 overflow-x-auto whitespace-pre-wrap rounded-xl bg-slate-950 p-4 font-mono text-sm text-green-200"
      >
        {response
          ? response.results.map(sqlResultText).join("\n\n")
          : output || "Run SQL to begin."}
      </pre>
      {response?.results.map((result, index) =>
        result.columns ? <SqlResultTable key={output + index} result={result} /> : null,
      )}
    </>
  );
}

export function SqlTerminal() {
  const frame = useRef<HTMLIFrameElement>(null);
  const runtime = useBrowserPython(frame);
  const [source, setSource] = useState(starter);
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState("");
  const response = parseSqlResponse(runtime.output);
  const schema = response?.schema ?? [];

  function execute(query: string, mode: SqlMode = "query") {
    if (runtime.running) {
      return;
    }
    const program = buildSqlProgram(query, mode);
    if (!program) {
      setError("SQL is blank or exceeds the runtime transport limit.");
      return;
    }
    setError("");
    if (mode === "query") {
      setHistory((previous) =>
        [query, ...previous.filter((item) => item !== query)].slice(0, 30),
      );
    }
    runtime.run(program);
  }

  function reset() {
    if (!window.confirm("Discard the current database?")) {
      return;
    }
    runtime.stop("Database reset. Run SQL to load the sample database.");
    setSource(starter);
    setHistory([]);
    setError("");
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
          <p className="text-sm text-slate-600">SQLite · private practice database</p>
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
            className={sqlButton}
            disabled={runtime.running}
            onClick={() => setSource(example.sql)}
          >
            {example.label}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <SqlSchema tables={schema} onSelect={setSource} />
        <div className="min-w-0 space-y-3">
          <SqlEditor
            source={source}
            schema={schema}
            onChange={setSource}
            onRun={() => execute(source)}
            onRunSelection={(query) => execute(query)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg bg-[#286518] px-4 py-2 font-bold text-white disabled:opacity-50"
              disabled={runtime.running || !source.trim()}
              onClick={() => execute(source)}
            >
              Run SQL
            </button>
            <button
              type="button"
              className={sqlButton}
              disabled={runtime.running || !source.trim()}
              onClick={() => execute(source, "plan")}
            >
              Explain query
            </button>
            <button
              type="button"
              className={sqlButton}
              disabled={!runtime.running}
              onClick={() => runtime.stop("Execution stopped. Database discarded.")}
            >
              Stop
            </button>
            <button type="button" className={sqlButton} onClick={runtime.clear}>
              Clear output
            </button>
            <button type="button" className={sqlButton} onClick={reset}>
              Reset database
            </button>
          </div>
          <SqlResults output={runtime.output} error={error} response={response} />
        </div>
      </div>
      <SqlIdeTools
        engine="sqlite"
        schema={schema}
        source={source}
        response={response}
        onSource={setSource}
        busy={runtime.running}
      />
      <NativeSqlPanel />
      <SqlHistory history={history} onSelect={setSource} />
      <SqlFiles
        source={source}
        busy={runtime.running}
        project={response?.project}
        onRun={execute}
        onSource={setSource}
      />
      <p className="text-xs text-slate-600">
        Stop, Reset or reload discards unsaved changes. Results are bounded. Ctrl/⌘ +
        Enter runs SQL. Do not enter personal data or credentials.
      </p>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";

import {
  endNativeSql,
  runNativeSql,
  startNativeSql,
} from "@/app/workspace/native-sql-actions";
import type { NativeSqlEngine } from "@/lib/risa-native-sql";
import { SqlEditor, SqlSchema, SqlResultTable, sqlButton } from "./risa-sql-studio-tools";
import { parseSqlResponse, sqlResultText, type SqlTable } from "@/lib/risa-sql-studio";
import { SqlIdeTools } from "./risa-sql-ide-tools";
import { NativeSqlProjects } from "./risa-native-sql-projects";

type NativeSession = { session: string; expires: number };

export function NativeSqlPanel() {
  const [engine, setEngine] = useState<NativeSqlEngine>("postgresql");
  const [session, setSession] = useState<NativeSession | null>(null);
  const [source, setSource] = useState("SELECT VERSION();");
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [schema, setSchema] = useState<SqlTable[]>([]);
  const response = parseSqlResponse(output);
  const canRun = Boolean(session) && !busy && Boolean(source.trim());

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = setTimeout(
      () => {
        setSession(null);
        setOutput("Session expired. Start a new database session.");
      },
      Math.max(0, session.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session]);

  async function start() {
    setBusy(true);
    try {
      const result = await startNativeSql(engine);
      if ("session" in result && result.session) {
        setSession({ session: result.session, expires: result.expires });
        setOutput(result.output);
        setSchema([]);
      } else {
        setOutput(result.error ?? "Database unavailable.");
      }
    } catch {
      setOutput("Database connection failed.");
    } finally {
      setBusy(false);
    }
  }

  async function run(query = source) {
    if (!session || busy || !query.trim()) {
      return;
    }
    setBusy(true);
    try {
      const result = await runNativeSql(engine, session.session, query);
      const next = "error" in result ? (result.error ?? "Query failed.") : result.output;
      const parsed = parseSqlResponse(next);
      if (parsed?.schemaFresh) {
        setSchema(parsed.schema);
      }
      setOutput(next);
    } catch {
      setOutput("Database request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!session) {
      return;
    }
    setBusy(true);
    try {
      const result = await endNativeSql(engine, session.session);
      if ("stopped" in result && result.stopped) {
        setSession(null);
        setSchema([]);
        setOutput("Database session ended.");
      } else {
        setOutput(result.error ?? "Shutdown could not be confirmed.");
        if (session.expires <= Date.now()) {
          setSession(null);
        }
      }
    } catch {
      setOutput("Shutdown could not be confirmed. The sandbox expires automatically.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-slate-200 p-4">
      <summary className="cursor-pointer font-bold">
        Native PostgreSQL and MySQL labs
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-slate-600">
          Separate, fifteen-minute, administrator-only database sandboxes. Each session
          retains its database connection, so transactions can span multiple runs. Data is
          discarded when the session ends unless exported.
        </p>
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold">
          Database engine
          <select
            value={engine}
            disabled={busy || Boolean(session)}
            onChange={(event) =>
              setEngine(event.target.value === "mysql" ? "mysql" : "postgresql")
            }
            className="rounded-lg border border-slate-300 p-2"
          >
            <option value="postgresql">PostgreSQL</option>
            <option value="mysql">MySQL</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={sqlButton}
            disabled={busy || Boolean(session)}
            onClick={start}
          >
            Start database
          </button>
          <button
            type="button"
            className={sqlButton}
            disabled={busy || !session}
            onClick={stop}
          >
            End database session
          </button>
        </div>
        {session && (
          <p className="text-xs text-slate-600">
            Session expires {new Date(session.expires).toLocaleTimeString()}.
          </p>
        )}
        <SqlSchema tables={schema} onSelect={setSource} engine={engine} />
        <SqlEditor
          source={source}
          schema={schema}
          onChange={setSource}
          onRun={() => void run()}
          onRunSelection={(query) => void run(query)}
          engine={engine}
          label="Native SQL editor"
          maxLength={4000}
        />
        <button
          type="button"
          className={sqlButton}
          disabled={!canRun}
          onClick={() => void run()}
        >
          Run native SQL
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={busy || !source.trim()}
          onClick={() => setSource("EXPLAIN " + source)}
        >
          Generate EXPLAIN
        </button>
        <SqlIdeTools
          engine={engine}
          schema={schema}
          source={source}
          response={response}
          onSource={setSource}
          busy={busy}
        />
        <NativeSqlProjects
          key={engine}
          engine={engine}
          session={session?.session}
          busy={busy}
          setBusy={setBusy}
          onOutput={setOutput}
        />
        <NativeResults busy={busy} output={output} />
      </div>
    </details>
  );
}

function NativeResults({ busy, output }: { busy: boolean; output: string }) {
  const response = parseSqlResponse(output);
  return (
    <>
        <div
          role="status"
          aria-label="Native SQL output"
          className="min-h-16 whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-3 font-mono text-xs text-green-200"
        >
          {busy
            ? "Working…"
            : response
              ? response.results.map(sqlResultText).join("\n\n")
              : output || "Start a database session first."}
        </div>
        {response?.results.map((result, index) =>
          result.columns ? <SqlResultTable key={output + index} result={result} /> : null,
        )}
    </>
  );
}

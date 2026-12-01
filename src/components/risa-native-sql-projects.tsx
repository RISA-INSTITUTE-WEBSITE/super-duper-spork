"use client";

import { useState } from "react";

import { transferNativeSql } from "@/app/workspace/native-sql-actions";
import type { NativeSqlEngine } from "@/lib/risa-native-sql";
import { SqlCloudProjects } from "./risa-sql-cloud-projects";
import { downloadSqlFile, sqlButton } from "./risa-sql-studio-tools";

type Props = {
  engine: NativeSqlEngine;
  session?: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onOutput: (output: string) => void;
};

export function NativeSqlProjects({ engine, session, busy, setBusy, onOutput }: Props) {
  const [project, setProject] = useState<string>();

  async function transfer(mode: "backup" | "restore", dump = "") {
    if (!session || busy) {
      return;
    }
    setBusy(true);
    if (mode === "backup") {
      setProject(undefined);
    }
    try {
      const result = await transferNativeSql(engine, session, { mode, dump });
      if (result.dump) {
        setProject(result.dump);
        onOutput("Native project ready to download or save to cloud.");
      } else if (result.restored) {
        setProject(undefined);
        onOutput(result.output ?? "Backup applied.");
      } else {
        onOutput(result.error ?? "Project operation failed.");
      }
    } catch {
      onOutput("Project request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-lg border border-slate-200 p-3">
      <summary className="font-bold">Native database projects</summary>
      <p className="mt-2 text-xs text-slate-600">
        Commit or roll back before saving. Restores are staged in a new isolated database.
        A successful restore replaces the current database; a failed restore preserves it.
        Backups are limited to 16 KB.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={sqlButton}
          disabled={!session || busy}
          onClick={() => void transfer("backup")}
        >
          Prepare native backup
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={!project || busy}
          onClick={() =>
            downloadSqlFile(engine + "-project.sql", project ?? "", "text/plain")
          }
        >
          Download native backup
        </button>
        <label className="text-xs">
          Import native SQL backup
          <input
            type="file"
            accept=".sql,text/plain"
            disabled={!session || busy}
            className="block max-w-full"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file || file.size > 16000) {
                onOutput("Choose a SQL backup of at most 16 KB.");
                return;
              }
              if (
                window.confirm("Apply this SQL file to the current disposable database?")
              ) {
                try {
                  await transfer("restore", await file.text());
                } catch {
                  onOutput("Unable to read backup.");
                }
              }
            }}
          />
        </label>
      </div>
      <SqlCloudProjects
        engine={engine}
        project={project}
        busy={busy}
        canRestore={Boolean(session)}
        onRestore={(dump) => void transfer("restore", dump)}
      />
    </details>
  );
}

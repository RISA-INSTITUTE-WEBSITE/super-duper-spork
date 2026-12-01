"use client";

import { useState } from "react";

import {
  deleteSqlProject,
  loadSqlProject,
  saveSqlProject,
} from "@/app/workspace/sql-project-actions";
import { sqlButton } from "./risa-sql-studio-tools";

type Props = {
  project?: string;
  busy: boolean;
  onRestore: (dump: string) => void;
};

export function SqlCloudProjects({ project, busy, onRestore }: Props) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function perform(action: "save" | "load" | "delete") {
    setPending(true);
    setMessage("");
    try {
      if (action === "save") {
        const result = await saveSqlProject(project ?? "");
        setMessage(result.error ?? "Cloud backup saved.");
      } else if (action === "load") {
        const result = await loadSqlProject();
        if ("dump" in result && result.dump) {
          onRestore(result.dump);
          setMessage("Cloud backup loaded into restore operation. Check query results.");
        } else {
          setMessage(result.error ?? "Cloud backup unavailable.");
        }
      } else {
        const result = await deleteSqlProject();
        setMessage(result.error ?? "Cloud backup deleted.");
      }
    } catch {
      setMessage("Cloud backup request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
      <h4 className="text-sm font-bold">Private cloud backup</h4>
      <p className="text-xs text-slate-600">
        One small backup per administrator. Prepare a project backup first, then save.
        Never store real student data or credentials here.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={sqlButton}
          disabled={busy || pending || !project}
          onClick={() => {
            if (window.confirm("Replace your previous cloud backup?")) {
              void perform("save");
            }
          }}
        >
          Save to cloud
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={busy || pending}
          onClick={() => {
            if (window.confirm("Replace the current database with your cloud backup?")) {
              void perform("load");
            }
          }}
        >
          Restore from cloud
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={busy || pending}
          onClick={() => {
            if (window.confirm("Delete your cloud backup?")) {
              void perform("delete");
            }
          }}
        >
          Delete cloud backup
        </button>
      </div>
      <p role="status" className="text-xs text-slate-700">
        {pending ? "Working…" : message}
      </p>
    </div>
  );
}

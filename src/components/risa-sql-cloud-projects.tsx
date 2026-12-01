"use client";

import { useState } from "react";

import {
  deleteNamedSqlProject,
  listNamedSqlProjects,
  loadNamedSqlProject,
  saveNamedSqlProject,
} from "@/app/workspace/sql-named-project-actions";
import { sqlButton } from "./risa-sql-studio-tools";

type Props = {
  project?: string;
  busy: boolean;
  engine?: "sqlite" | "postgresql" | "mysql";
  canRestore?: boolean;
  onRestore: (dump: string) => void;
};

export function SqlCloudProjects({
  project,
  busy,
  engine = "sqlite",
  canRestore = true,
  onRestore,
}: Props) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [slot, setSlot] = useState(1);
  const [name, setName] = useState("My project");
  const [loaded, setLoaded] = useState("");
  const [projects, setProjects] = useState<{ slot: number; name: string }[]>([]);

  async function refresh() {
    const result = await listNamedSqlProjects(engine);
    if ("projects" in result && result.projects) {
      setProjects(result.projects);
    } else {
      setMessage(result.error ?? "Project list unavailable.");
    }
  }

  async function perform(action: "save" | "load" | "delete" | "list") {
    setPending(true);
    setMessage("");
    try {
      if (action === "save") {
        const result = await saveNamedSqlProject(engine, slot, name, project ?? "");
        setLoaded("");
        setMessage(result.error ?? "Cloud backup saved.");
        await refresh();
      } else if (action === "load") {
        const result = await loadNamedSqlProject(engine, slot);
        if ("dump" in result && result.dump) {
          setLoaded(result.dump);
          setName(result.name);
          setMessage("Backup loaded. Apply it when the database is ready.");
        } else {
          setLoaded("");
          setMessage(result.error ?? "Cloud backup unavailable.");
        }
      } else if (action === "delete") {
        const result = await deleteNamedSqlProject(engine, slot);
        setLoaded("");
        setMessage(result.error ?? "Cloud backup deleted.");
        await refresh();
      } else {
        await refresh();
      }
    } catch {
      setMessage("Cloud backup request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
      <h4 className="text-sm font-bold">Private cloud projects</h4>
      <p className="text-xs text-slate-600">
        Ten named slots per database engine. Prepare a backup first, then save.
        Never store real student data or credentials here.
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="text-sm">
          Project slot
          <select
            value={slot}
            disabled={busy || pending}
            onChange={(event) => {
              const next = Number(event.target.value);
              setSlot(next);
              setLoaded("");
              setName(projects.find((item) => item.slot === next)?.name ?? "My project");
            }}
            className="ml-2 rounded border border-slate-300 p-2"
          >
            {Array.from({ length: 10 }, (_, index) => index + 1).map((item) => (
              <option key={item} value={item}>
                {item}: {projects.find((entry) => entry.slot === item)?.name ?? "Slot"}
              </option>
            ))}
          </select>
        </label>
        <input
          aria-label="Project name"
          value={name}
          maxLength={80}
          disabled={busy || pending}
          onChange={(event) => setName(event.target.value)}
          className="rounded border border-slate-300 px-2 text-sm"
        />
        <button
          type="button"
          className={sqlButton}
          disabled={busy || pending}
          onClick={() => void perform("list")}
        >
          Refresh projects
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={sqlButton}
          disabled={busy || pending || !project || !name.trim()}
          onClick={() => {
            if (window.confirm("Save to this slot, replacing any existing backup?")) {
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
          onClick={() => void perform("load")}
        >
          Load cloud backup
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={busy || pending || !loaded || !canRestore}
          onClick={() => {
            if (window.confirm("Apply this backup? Existing objects may be replaced.")) {
              onRestore(loaded);
              setLoaded("");
            }
          }}
        >
          Apply loaded backup
        </button>
        <button
          type="button"
          className={sqlButton}
          disabled={busy || pending}
          onClick={() => {
            if (window.confirm("Delete the selected cloud backup?")) {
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

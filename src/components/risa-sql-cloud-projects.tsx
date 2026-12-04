"use client";

import { useState } from "react";

import {
  deleteNamedSqlProject,
  listNamedSqlProjects,
  loadNamedSqlProject,
  saveNamedSqlProject,
} from "@/app/workspace/sql-named-project-actions";
import { sqlButton } from "./risa-sql-studio-tools";
import { SqlRevisionHistory } from "./risa-sql-revision-history";

type Props = {
  project?: string;
  busy: boolean;
  engine?: "sqlite" | "postgresql" | "mysql";
  canRestore?: boolean;
  onRestore: (dump: string) => void;
};

type ProjectMetadata = { slot: number; name: string };
type Action = "save" | "load" | "delete" | "list";

function ProjectSelector({
  slot,
  name,
  projects,
  disabled,
  onSlot,
  onName,
  onRefresh,
}: {
  slot: number;
  name: string;
  projects: ProjectMetadata[];
  disabled: boolean;
  onSlot: (slot: number) => void;
  onName: (name: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <label className="text-sm">
        Project slot
        <select
          value={slot}
          disabled={disabled}
          onChange={(event) => onSlot(Number(event.target.value))}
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
        disabled={disabled}
        onChange={(event) => onName(event.target.value)}
        className="rounded border border-slate-300 px-2 text-sm"
      />
      <button type="button" className={sqlButton} disabled={disabled} onClick={onRefresh}>
        Refresh projects
      </button>
    </div>
  );
}

function ProjectButtons({
  disabled,
  saveEnabled,
  restoreEnabled,
  onAction,
  onApply,
}: {
  disabled: boolean;
  saveEnabled: boolean;
  restoreEnabled: boolean;
  onAction: (action: Action) => void;
  onApply: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={sqlButton}
        disabled={!saveEnabled}
        onClick={() => {
          if (window.confirm("Save to this slot, replacing any existing backup?")) {
            onAction("save");
          }
        }}
      >
        Save to cloud
      </button>
      <button
        type="button"
        className={sqlButton}
        disabled={disabled}
        onClick={() => onAction("load")}
      >
        Load cloud backup
      </button>
      <button
        type="button"
        className={sqlButton}
        disabled={!restoreEnabled}
        onClick={() => {
          if (window.confirm("Apply this backup? Existing objects may be replaced.")) {
            onApply();
          }
        }}
      >
        Apply loaded backup
      </button>
      <button
        type="button"
        className={sqlButton}
        disabled={disabled}
        onClick={() => {
          if (window.confirm("Delete the selected cloud backup?")) {
            onAction("delete");
          }
        }}
      >
        Delete cloud backup
      </button>
    </div>
  );
}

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
  const [projects, setProjects] = useState<ProjectMetadata[]>([]);
  const disabled = busy || pending;

  async function refresh() {
    const result = await listNamedSqlProjects(engine);
    if (result.projects) {
      setProjects(result.projects);
    } else {
      setMessage(result.error ?? "Project list unavailable.");
    }
  }

  async function save() {
    const result = await saveNamedSqlProject(engine, slot, { name, dump: project ?? "" });
    setLoaded("");
    setMessage(result.error ?? "Cloud backup saved.");
    await refresh();
  }

  async function load() {
    const result = await loadNamedSqlProject(engine, slot);
    if (result.dump && result.name) {
      setLoaded(result.dump);
      setName(result.name);
      setMessage("Backup loaded. Apply it when the database is ready.");
    } else {
      setLoaded("");
      setMessage(result.error ?? "Cloud backup unavailable.");
    }
  }

  async function remove() {
    const result = await deleteNamedSqlProject(engine, slot);
    setLoaded("");
    setMessage(result.error ?? "Cloud backup deleted.");
    await refresh();
  }

  async function perform(action: Action) {
    setPending(true);
    setMessage("");
    try {
      await { save, load, delete: remove, list: refresh }[action]();
    } catch {
      setMessage("Cloud backup request failed.");
    } finally {
      setPending(false);
    }
  }

  function selectSlot(next: number) {
    setSlot(next);
    setLoaded("");
    setName(projects.find((item) => item.slot === next)?.name ?? "My project");
  }

  return (
    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
      <h4 className="text-sm font-bold">Private cloud projects</h4>
      <p className="text-xs text-slate-600">
        Ten named slots per database engine. Prepare a backup first, then save. Never
        store real student data or credentials here.
      </p>
      <ProjectSelector
        slot={slot}
        name={name}
        projects={projects}
        disabled={disabled}
        onSlot={selectSlot}
        onName={setName}
        onRefresh={() => void perform("list")}
      />
      <ProjectButtons
        disabled={disabled}
        saveEnabled={!disabled && Boolean(project) && Boolean(name.trim())}
        restoreEnabled={!disabled && Boolean(loaded) && canRestore}
        onAction={(action) => void perform(action)}
        onApply={() => {
          onRestore(loaded);
          setLoaded("");
        }}
      />
      <SqlRevisionHistory
        key={engine + slot}
        engine={engine}
        slot={slot}
        disabled={disabled}
        onLoad={(dump, title) => {
          setLoaded(dump);
          setName(title);
        }}
      />
      <p role="status" className="text-xs text-slate-700">
        {pending ? "Working…" : message}
      </p>
    </div>
  );
}

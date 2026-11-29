"use client";

import { useState } from "react";

import {
  loadCloudPowerShellProject,
  saveCloudPowerShellProject,
} from "@/app/workspace/powershell-project-actions";

import {
  parseProject,
  projectStorageKey,
  saveProjectScript,
  type ProjectScript,
} from "@/lib/risa-powershell-project";

export function PowerShellProject({
  source,
  onOpen,
  disabled,
  ready,
  onExecute,
}: {
  source: string;
  onOpen: (source: string) => void;
  disabled: boolean;
  ready: boolean;
  onExecute: (scripts: ProjectScript[], entry: string, run: boolean) => void;
}) {
  const [name, setName] = useState("main.ps1");
  const [scripts, setScripts] = useState<ProjectScript[]>([]);
  const [notice, setNotice] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [entry, setEntry] = useState("");

  function load() {
    try {
      setScripts(parseProject(localStorage.getItem(projectStorageKey)));
      setNotice("");
    } catch {
      setNotice("Local project storage could not be read.");
    }
  }

  function update(next: ProjectScript[]) {
    localStorage.setItem(projectStorageKey, JSON.stringify(next));
    setScripts(next);
  }

  function save() {
    try {
      const current = parseProject(localStorage.getItem(projectStorageKey));
      update(saveProjectScript(current, { name: name.trim(), source }));
      setNotice("Saved in this browser.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Local save failed.");
    }
  }

  async function cloudSave() {
    if (
      !window.confirm("Replace your private cloud backup with the saved browser project?")
    ) {
      return;
    }
    setSyncing(true);
    try {
      const result = await saveCloudPowerShellProject(
        parseProject(localStorage.getItem(projectStorageKey)),
      );
      setNotice(
        result.saved ? "Cloud backup saved." : (result.error ?? "Cloud save failed."),
      );
    } catch {
      setNotice("Cloud backup failed.");
    } finally {
      setSyncing(false);
    }
  }

  async function cloudLoad() {
    if (!window.confirm("Replace your saved browser project with the cloud backup?")) {
      return;
    }
    setSyncing(true);
    try {
      const result = await loadCloudPowerShellProject();
      if (result.scripts) {
        update(result.scripts);
        setEntry("");
        setNotice("Cloud backup restored.");
      } else {
        setNotice(result.error ?? "Cloud load failed.");
      }
    } catch {
      setNotice("Cloud backup could not be restored.");
    } finally {
      setSyncing(false);
    }
  }

  function remove(item: ProjectScript) {
    if (!window.confirm("Delete locally saved " + item.name + "?")) {
      return;
    }
    try {
      const current = parseProject(localStorage.getItem(projectStorageKey));
      update(current.filter((script) => script.name !== item.name));
      setNotice("Local script deleted.");
    } catch {
      setNotice("Local deletion failed.");
    }
  }

  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open) {
          load();
        }
      }}
      className="rounded border border-slate-700 p-3 text-xs"
    >
      <summary className="cursor-pointer font-semibold">Project explorer</summary>
      <p className="my-2 text-slate-400">
        Save named scripts locally or back up to your private cloud project. Avoid storing
        secrets.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Script filename"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          className="rounded border border-slate-600 bg-slate-900 p-2"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={save}
          className="rounded bg-blue-800 px-3 disabled:opacity-50"
        >
          Save to project
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={syncing || disabled}
          onClick={() => void cloudSave()}
          className="rounded border border-slate-600 p-2"
        >
          Back up to cloud
        </button>
        <button
          type="button"
          disabled={syncing || disabled}
          onClick={() => void cloudLoad()}
          className="rounded border border-slate-600 p-2"
        >
          Restore cloud backup
        </button>
      </div>
      <ul className="mt-2 space-y-1">
        {scripts.map((item) => (
          <li key={item.name} className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                if (
                  source &&
                  source !== item.source &&
                  !window.confirm("Replace the current editor contents?")
                ) {
                  return;
                }
                setName(item.name);
                onOpen(item.source);
              }}
              className="underline"
            >
              {item.name}
            </button>
            <button
              type="button"
              aria-label={"Delete " + item.name}
              onClick={() => remove(item)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="Project entry script"
          value={entry}
          onChange={(event) => setEntry(event.target.value)}
          className="rounded border border-slate-600 bg-slate-900 p-2"
        >
          <option value="">Select entry script</option>
          {scripts.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!ready || disabled || !scripts.some((item) => item.name === entry)}
          onClick={() => onExecute(scripts, entry, true)}
          className="rounded bg-blue-800 p-2 disabled:opacity-50"
        >
          Run project
        </button>
        <button
          type="button"
          disabled={!ready || disabled || !scripts.some((item) => item.name === entry)}
          onClick={() => onExecute(scripts, entry, false)}
          className="rounded border border-slate-600 p-2 disabled:opacity-50"
        >
          Open project in terminal
        </button>
      </div>
      <p className="mt-2 text-slate-400">
        Execution uses the saved files, not unsaved editor changes. Each run stages a
        fresh project in the guest.
      </p>
      <p role="status">{notice}</p>
    </details>
  );
}

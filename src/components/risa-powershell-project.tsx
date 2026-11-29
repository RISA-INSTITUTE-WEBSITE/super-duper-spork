"use client";

import { useState } from "react";

import {
  loadCloudPowerShellProject,
  saveCloudPowerShellProject,
  syncCloudPowerShellProject,
} from "@/app/workspace/powershell-project-actions";

import {
  parseProject,
  projectStorageKey,
  saveProjectScript,
  type ProjectScript,
} from "@/lib/risa-powershell-project";

function projectControlState(ready: boolean, disabled: boolean, entry: string) {
  const unavailable = !ready || disabled;
  return {
    unavailable,
    testDisabled: unavailable || !entry.toLowerCase().endsWith(".tests.ps1"),
  };
}

export function PowerShellProject({
  source,
  onOpen,
  disabled,
  ready,
  onExecute,
  onTest,
  onGit,
}: {
  source: string;
  onOpen: (source: string) => void;
  disabled: boolean;
  ready: boolean;
  onTest: (scripts: ProjectScript[], entry: string) => void;
  onGit: (restore: boolean) => void;
  onExecute: (scripts: ProjectScript[], entry: string, run: boolean) => void;
}) {
  const [name, setName] = useState("main.ps1");
  const [scripts, setScripts] = useState<ProjectScript[]>([]);
  const [notice, setNotice] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [entry, setEntry] = useState("");
  const [autoSync, setAutoSync] = useState(false);
  const [revision, setRevision] = useState<string | null>(null);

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

  async function sync(next: ProjectScript[]) {
    if (!autoSync) {
      return;
    }
    setSyncing(true);
    try {
      const result = await syncCloudPowerShellProject(next, revision);
      if ("revision" in result && result.revision) {
        setRevision(result.revision);
        setNotice("Local and cloud project saved.");
      } else {
        setAutoSync(false);
        setNotice(result.error ?? "Sync stopped.");
      }
    } catch {
      setAutoSync(false);
      setNotice("Sync stopped. Local changes retained.");
    } finally {
      setSyncing(false);
    }
  }

  async function enableSync() {
    if (autoSync) {
      setAutoSync(false);
      return;
    }
    setSyncing(true);
    try {
      const result = await loadCloudPowerShellProject();
      const local = parseProject(localStorage.getItem(projectStorageKey));
      if (!result.scripts || JSON.stringify(result.scripts) !== JSON.stringify(local)) {
        setNotice(
          "Cloud and local projects differ. Back up or restore before enabling sync.",
        );
        return;
      }
      setRevision(result.revision ?? null);
      setAutoSync(true);
      setNotice("Sync enabled for future saved changes.");
    } catch {
      setNotice("Unable to enable sync.");
    } finally {
      setSyncing(false);
    }
  }

  function save() {
    try {
      const current = parseProject(localStorage.getItem(projectStorageKey));
      const next = saveProjectScript(current, { name: name.trim(), source });
      update(next);
      void sync(next);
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
    setAutoSync(false);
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
    setAutoSync(false);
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
      const next = current.filter((script) => script.name !== item.name);
      update(next);
      void sync(next);
      setNotice("Local script deleted.");
    } catch {
      setNotice("Local deletion failed.");
    }
  }

  const controls = projectControlState(ready, disabled, entry);
  const savingDisabled = disabled || syncing;
  const executionDisabled =
    controls.unavailable || !scripts.some((item) => item.name === entry);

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
          disabled={savingDisabled}
          onClick={save}
          className="rounded bg-blue-800 px-3 disabled:opacity-50"
        >
          Save to project
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={savingDisabled}
          onClick={() => void cloudSave()}
          className="rounded border border-slate-600 p-2"
        >
          Back up to cloud
        </button>
        <button
          type="button"
          disabled={savingDisabled}
          onClick={() => void cloudLoad()}
          className="rounded border border-slate-600 p-2"
        >
          Restore cloud backup
        </button>
      </div>
      <button
        type="button"
        disabled={savingDisabled}
        onClick={() => void enableSync()}
        className="mt-2 rounded border border-slate-600 p-2"
      >
        {autoSync ? "Disable automatic sync" : "Enable automatic sync"}
      </button>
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
              disabled={savingDisabled}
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
          disabled={executionDisabled}
          onClick={() => onExecute(scripts, entry, true)}
          className="rounded bg-blue-800 p-2 disabled:opacity-50"
        >
          Run project
        </button>
        <button
          type="button"
          disabled={executionDisabled}
          onClick={() => onExecute(scripts, entry, false)}
          className="rounded border border-slate-600 p-2 disabled:opacity-50"
        >
          Open project in terminal
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={controls.testDisabled}
          onClick={() => onTest(scripts, entry)}
          className="rounded border border-slate-600 p-2"
        >
          Run tests
        </button>
        <button
          type="button"
          disabled={controls.unavailable}
          onClick={() => {
            if (window.confirm("Replace your cloud Git backup with committed history?")) {
              onGit(false);
            }
          }}
          className="rounded border border-slate-600 p-2"
        >
          Back up Git
        </button>
        <button
          type="button"
          disabled={controls.unavailable}
          onClick={() => onGit(true)}
          className="rounded border border-slate-600 p-2"
        >
          Restore Git
        </button>
      </div>
      <p className="mt-2 text-slate-400">
        Git backup includes committed history only. Tests run saved .Tests.ps1 files in a
        separate PowerShell process.
      </p>
      <p className="mt-2 text-slate-400">
        Execution uses the saved files, not unsaved editor changes. Each run stages a
        fresh project in the guest.
      </p>
      <p role="status">{notice}</p>
    </details>
  );
}

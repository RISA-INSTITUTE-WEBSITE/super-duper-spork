"use client";

import { useState } from "react";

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
}: {
  source: string;
  onOpen: (source: string) => void;
  disabled: boolean;
}) {
  const [name, setName] = useState("main.ps1");
  const [scripts, setScripts] = useState<ProjectScript[]>([]);
  const [notice, setNotice] = useState("");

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
    <details onToggle={(event) => {
        if (event.currentTarget.open) {
          load();
        }
      }} className="rounded border border-slate-700 p-3 text-xs">
      <summary className="cursor-pointer font-semibold">Project explorer</summary>
      <p className="my-2 text-slate-400">Save named scripts in this browser only. Avoid storing secrets on shared devices.</p>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Script filename" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className="rounded border border-slate-600 bg-slate-900 p-2"/>
        <button type="button" disabled={disabled} onClick={save} className="rounded bg-blue-800 px-3 disabled:opacity-50">Save to project</button>
      </div>
      <ul className="mt-2 space-y-1">
        {scripts.map((item) => (
          <li key={item.name} className="flex items-center justify-between gap-2">
            <button type="button" disabled={disabled} onClick={() => {
              if (source && source !== item.source && !window.confirm("Replace the current editor contents?")) {
                return;
              }
              setName(item.name);
              onOpen(item.source);
            }} className="underline">{item.name}</button>
            <button type="button" aria-label={"Delete " + item.name} onClick={() => remove(item)}>Delete</button>
          </li>
        ))}
      </ul>
      <p role="status">{notice}</p>
    </details>
  );
}

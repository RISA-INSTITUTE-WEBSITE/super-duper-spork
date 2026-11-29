"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { exampleScript } from "@/components/risa-powershell-guide";
import { PowerShellProject } from "@/components/risa-powershell-project";
import {
  applyCompletion,
  type CompletionResult,
} from "@/lib/risa-powershell-completion-types";
import type { ScriptDiagnostic } from "@/lib/risa-powershell-diagnostics";
import type { ProjectScript } from "@/lib/risa-powershell-project";
import { highlightPowerShell } from "@/lib/risa-powershell-highlight";

type Props = {
  ready: boolean;
  active: boolean;
  busy: boolean;
  debugging: boolean;
  onRun: (source: string) => void;
  onDebug: (source: string, line: number) => void;
  onCheck: (
    source: string,
  ) => Promise<{ diagnostics?: ScriptDiagnostic[]; error?: string }>;
  onSuggest: (
    source: string,
    cursor: number,
  ) => Promise<{ completion?: CompletionResult; error?: string }>;
  onTest: (scripts: ProjectScript[], entry: string) => void;
  onGit: (restore: boolean) => void;
  onProject: (scripts: ProjectScript[], entry: string, run: boolean) => void;
  onDebugKey: (key: string) => void;
};

const colors: Record<string, string> = {
  comment: "text-slate-400",
  string: "text-amber-300",
  variable: "text-cyan-300",
  number: "text-emerald-300",
  cmdlet: "text-yellow-200",
  keyword: "text-violet-300",
  plain: "text-slate-100",
};

const debugKeys = [
  ["Step into", "s"],
  ["Step over", "v"],
  ["Step out", "o"],
  ["Continue", "c"],
  ["Call stack", "k"],
  ["Stop debug", "q"],
] as const;

function editorControlState(props: Props, checking: boolean, source: string) {
  const projectDisabled = checking || props.busy || props.debugging;
  const disabled = !props.ready || projectDisabled;
  return {
    projectDisabled,
    disabled,
    scriptDisabled: disabled || !source.trim(),
  };
}

function isValidBreakpoint(line: string, source: string) {
  const number = Number(line);
  return Number.isInteger(number) && number >= 1 && number <= source.split("\n").length;
}

function DiagnosticsStatus({
  checking,
  notice,
  diagnostics,
  onSelect,
}: {
  checking: boolean;
  notice: string;
  diagnostics: ScriptDiagnostic[] | null;
  onSelect: (line: number) => void;
}) {
  return (
    <div role="status" aria-label="PowerShell diagnostics" className="text-xs">
      {checking && "Checking native PowerShell syntax…"}
      {notice}
      {diagnostics?.length === 0 && "No syntax errors."}
      {diagnostics?.map((item, index) => (
        <button
          key={index}
          type="button"
          onClick={() => onSelect(item.line)}
          className="block text-left text-red-300"
        >
          Line {item.line}, column {item.column}: {item.message}
        </button>
      ))}
    </div>
  );
}

export function PowerShellIde(props: Props) {
  const [source, setSource] = useState("");
  const [line, setLine] = useState("1");
  const [diagnostics, setDiagnostics] = useState<ScriptDiagnostic[] | null>(null);
  const [notice, setNotice] = useState("");
  const [checking, setChecking] = useState(false);
  const [autoCheck, setAutoCheck] = useState(false);
  const [suggestions, setSuggestions] = useState<CompletionResult | null>(null);
  const lastChecked = useRef<string | null>(null);
  const onCheck = props.onCheck;
  const active = props.active;
  const fileInput = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const highlight = useRef<HTMLPreElement>(null);
  const controls = editorControlState(props, checking, source);
  const disabled = controls.disabled;
  const validBreakpoint = isValidBreakpoint(line, source);
  const breakpoint = Number(line);

  function change(value: string) {
    setSource(value);
    setSuggestions(null);
    lastChecked.current = null;
    setDiagnostics(null);
    setNotice("");
  }

  const check = useCallback(async () => {
    setChecking(true);
    setNotice("");
    setDiagnostics(null);
    lastChecked.current = source;
    try {
      const result = await onCheck(source);
      setDiagnostics(result.diagnostics ?? null);
      setNotice(result.error ?? "");
    } catch {
      setNotice("Syntax check failed. Retry when the session is ready.");
    } finally {
      setChecking(false);
    }
  }, [source, onCheck]);

  useEffect(() => {
    if (
      !autoCheck ||
      !active ||
      disabled ||
      !source.trim() ||
      lastChecked.current === source
    ) {
      return;
    }
    const timer = window.setTimeout(() => void check(), 1200);
    return () => window.clearTimeout(timer);
  }, [autoCheck, active, disabled, source, check]);

  async function suggest() {
    setChecking(true);
    setNotice("");
    setSuggestions(null);
    try {
      const result = await props.onSuggest(
        source,
        editor.current?.selectionStart ?? source.length,
      );
      setSuggestions(result.completion ?? null);
      setNotice(result.error ?? "");
    } catch {
      setNotice("Unable to retrieve completions.");
    } finally {
      setChecking(false);
    }
  }

  function insertSuggestion(text: string) {
    if (!suggestions) {
      return;
    }
    const value = applyCompletion(source, suggestions, text);
    if (value.length > 16000) {
      setNotice("Script length limit reached.");
      return;
    }
    const offset = suggestions.start + text.length;
    change(value);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(offset, offset);
    });
  }

  async function openFile(file?: File) {
    if (!file) {
      return;
    }
    if (file.size > 64_000) {
      setNotice("Select a PowerShell script of at most 16,000 characters.");
      return;
    }
    try {
      const value = await file.text();
      if (value.length > 16_000 || value.includes("\0")) {
        setNotice("Script is too long or contains binary data.");
        return;
      }
      change(value);
    } catch {
      setNotice("Unable to read the selected script.");
    }
  }

  function saveFile() {
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/plain;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "risa-script.ps1";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function goToLine(number: number) {
    const offset = source
      .split("\n")
      .slice(0, number - 1)
      .join("\n").length;
    editor.current?.focus();
    editor.current?.setSelectionRange(
      number === 1 ? 0 : offset + 1,
      number === 1 ? 0 : offset + 1,
    );
  }

  return (
    <section
      aria-label="PowerShell IDE"
      className="mx-4 mb-4 space-y-3 rounded-lg border border-slate-700 p-3"
    >
      <h3 className="font-bold">PowerShell IDE</h3>
      <PowerShellProject
        source={source}
        onOpen={change}
        disabled={controls.projectDisabled}
        ready={props.ready}
        onExecute={props.onProject}
        onTest={props.onTest}
        onGit={props.onGit}
      />
      <div className="flex flex-wrap gap-2 text-xs [&_button]:rounded [&_button]:border [&_button]:border-slate-600 [&_button]:px-2 [&_button]:py-1 [&_button:disabled]:opacity-50">
        <button type="button" disabled={checking} onClick={() => change("")}>
          New script
        </button>
        <button
          type="button"
          disabled={checking}
          onClick={() => fileInput.current?.click()}
        >
          Open .ps1
        </button>
        <button type="button" onClick={saveFile} disabled={!source}>
          Save .ps1
        </button>
        <button type="button" disabled={checking} onClick={() => change(exampleScript)}>
          Load example
        </button>
        <input
          ref={fileInput}
          hidden
          type="file"
          accept=".ps1,.txt"
          onChange={(event) => {
            void openFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      <div className="relative h-64 overflow-hidden rounded border border-slate-600 bg-slate-900 font-mono text-sm leading-6">
        <pre
          ref={highlight}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words p-3 font-mono text-sm leading-6"
        >
          {highlightPowerShell(source).map((token) => (
            <span
              key={token.offset}
              data-powershell-token={token.kind}
              className={colors[token.kind]}
            >
              {token.text}
            </span>
          ))}
          {"\n"}
        </pre>
        <textarea
          ref={editor}
          aria-label="PowerShell script"
          value={source}
          onChange={(event) => change(event.target.value)}
          onScroll={(event) => {
            if (highlight.current) {
              highlight.current.scrollTop = event.currentTarget.scrollTop;
              highlight.current.scrollLeft = event.currentTarget.scrollLeft;
            }
          }}
          onKeyDown={(event) => {
            if (event.ctrlKey && event.code === "Space" && !disabled) {
              event.preventDefault();
              void suggest();
            }
            if (event.ctrlKey && event.key === "Enter" && !disabled && source.trim()) {
              event.preventDefault();
              props.onRun(source);
            }
          }}
          maxLength={16000}
          readOnly={checking}
          spellCheck={false}
          placeholder="# Write a multiline PowerShell script"
          className="absolute inset-0 h-full w-full resize-none bg-transparent p-3 font-mono text-sm leading-6 text-transparent caret-white placeholder:text-slate-500"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm [&_button]:rounded [&_button]:bg-blue-800 [&_button]:px-3 [&_button]:py-1 [&_button:disabled]:opacity-50">
        <button
          type="button"
          disabled={controls.scriptDisabled}
          onClick={() => props.onRun(source)}
        >
          Run script
        </button>
        <button
          type="button"
          disabled={controls.scriptDisabled}
          onClick={() => void check()}
        >
          Check syntax
        </button>
        <label className="flex items-center gap-2">
          Breakpoint line
          <input
            type="number"
            min={1}
            max={source.split("\n").length}
            value={line}
            onChange={(event) => setLine(event.target.value)}
            className="w-20 rounded border border-slate-600 bg-slate-900 p-1"
          />
        </label>
        <button
          type="button"
          disabled={controls.scriptDisabled || !validBreakpoint}
          onClick={() => props.onDebug(source, breakpoint)}
        >
          Debug script
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          disabled={disabled}
          onClick={() => void suggest()}
          className="rounded border border-slate-600 px-2 py-1 disabled:opacity-50"
        >
          IntelliSense
        </button>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={autoCheck}
            onChange={(event) => setAutoCheck(event.target.checked)}
          />{" "}
          Auto-check syntax
        </label>
      </div>
      {suggestions && (
        <div
          aria-label="Completion suggestions"
          className="max-h-48 overflow-auto rounded border border-slate-700 text-xs"
        >
          {suggestions.matches.length === 0 && (
            <p className="p-2">No matching completions.</p>
          )}
          {suggestions.matches.map((item, index) => (
            <button
              key={index}
              type="button"
              disabled={checking}
              onClick={() => insertSuggestion(item.text)}
              className="flex w-full justify-between gap-2 p-2 text-left hover:bg-slate-800"
            >
              <span>{item.label}</span>
              <span className="text-slate-400">{item.kind}</span>
            </button>
          ))}
        </div>
      )}
      {props.debugging && (
        <div className="flex flex-wrap gap-3 text-sm [&_button]:rounded [&_button]:border [&_button]:border-amber-600 [&_button]:px-2 [&_button]:py-1 [&_button:disabled]:opacity-50">
          {debugKeys.map(([label, key]) => (
            <button
              key={key}
              type="button"
              disabled={props.busy}
              onClick={() => props.onDebugKey(key)}
            >
              {label}
            </button>
          ))}
          <p className="w-full text-xs text-slate-400">
            Inspect variables in the terminal at the debug prompt.
          </p>
        </div>
      )}
      <DiagnosticsStatus
        checking={checking}
        notice={notice}
        diagnostics={diagnostics}
        onSelect={goToLine}
      />
      <p className="text-xs text-slate-400">
        Ctrl+Enter runs the script. Open and Save use local files. Debug at a PowerShell
        prompt.
      </p>
    </section>
  );
}

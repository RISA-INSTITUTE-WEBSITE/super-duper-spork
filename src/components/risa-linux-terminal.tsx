"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import {
  endLinuxSession,
  runLinuxCommand,
  startLinuxSession,
  updateLinuxShell,
} from "@/app/workspace/linux-actions";
import { exampleScript, PowerShellGuide } from "@/components/risa-powershell-guide";
import { linuxProfiles, type LinuxProfile } from "@/lib/risa-linux-profiles";
import type { ShellInput } from "@/lib/risa-linux-interactive";
import { terminalShortcut } from "@/lib/risa-terminal-shortcuts";

const keyButtons = [
  ["Tab", "Tab"],
  ["Esc", "Escape"],
  ["↑", "Up"],
  ["↓", "Down"],
  ["←", "Left"],
  ["→", "Right"],
  ["Backspace", "BSpace"],
  ["Ctrl+C", "C-c"],
  ["Ctrl+D", "C-d"],
  ["Ctrl+X", "C-x"],
  ["Ctrl+O", "C-o"],
  ["Ctrl+Z", "C-z"],
  ["Page up", "PageUp"],
  ["Page down", "PageDown"],
];

type ShellResult = Awaited<ReturnType<typeof updateLinuxShell>>;

function terminalError(result: ShellResult): string {
  return "error" in result ? (result.error ?? "Terminal request failed.") : "";
}

export function LinuxTerminal({ active }: { active: boolean }) {
  const [profile, setProfile] = useState<LinuxProfile>("ubuntu");
  const interactive = linuxProfiles[profile].interactive;
  const [session, setSession] = useState("");
  const [expires, setExpires] = useState(0);
  const [command, setCommand] = useState("");
  const [script, setScript] = useState("");
  const [scriptMode, setScriptMode] = useState(false);
  const [transcript, setTranscript] = useState("Start an isolated Linux session.");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const polling = useRef<Promise<void> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const consoleRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = window.setTimeout(
      () => {
        setSession("");
        setCommand("");
        setError("Session expired. Start a new session.");
      },
      Math.max(0, expires - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [session, expires]);

  useEffect(() => {
    if (!active || !session || !interactive) {
      return;
    }
    let disposed = false;
    async function refresh() {
      try {
        const result = await updateLinuxShell(session, { kind: "refresh", value: "" });
        if (!disposed) {
          if ("output" in result) {
            setTranscript(result.output);
            setError("");
          } else {
            setError(terminalError(result));
            if ("sessionEnded" in result && result.sessionEnded) {
              setSession("");
            }
          }
        }
      } catch {
        if (!disposed) {
          setError("Refresh failed. Use Refresh or retry your input.");
        }
      }
    }
    const timer = window.setInterval(() => {
      if (locked.current || polling.current || document.hidden) {
        return;
      }
      polling.current = refresh().finally(() => {
        polling.current = null;
      });
    }, 2500);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [active, session, interactive]);

  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [transcript]);

  async function start() {
    if (locked.current) {
      return;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    setTranscript("Starting Linux sandbox…");
    try {
      await polling.current;
      const result = await startLinuxSession(profile);
      if (result.session) {
        setExpires(result.expires);
        setSession(result.session);
        setTranscript(result.output);
      } else {
        setTranscript(result.error ?? "Unable to start Linux.");
      }
    } catch {
      setTranscript("Unable to start Linux. Check your connection.");
    } finally {
      locked.current = false;
      setBusy(false);
      requestAnimationFrame(() => input.current?.focus());
    }
  }

  async function stop() {
    if (locked.current) {
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      await polling.current;
      const result = await endLinuxSession(session);
      setError(result.stopped ? "Session ended." : (result.error ?? "Session ended."));
    } catch {
      setError("Shutdown not confirmed; the sandbox expires automatically.");
    } finally {
      setSession("");
      setCommand("");
      locked.current = false;
      setBusy(false);
    }
  }

  function accept(result: ShellResult) {
    if ("output" in result) {
      setTranscript(result.output);
      setError("");
    } else {
      setError(terminalError(result));
      if ("sessionEnded" in result && result.sessionEnded) {
        setSession("");
      }
    }
  }

  async function runArch(value: string) {
    const result = await runLinuxCommand(session, value);
    if ("output" in result) {
      setTranscript((old) =>
        (
          old +
          "\n$ " +
          value +
          "\n" +
          result.output +
          (result.exitCode ? "\n[Exit " + result.exitCode + "]" : "")
        ).slice(-80_000),
      );
      setCommand("");
      setError("");
    } else {
      accept(result);
    }
  }

  async function sendArch(kind: ShellInput["kind"], value: string) {
    if (kind === "line" && value.trim()) {
      await runArch(value);
    } else if (kind === "clear") {
      setTranscript("");
    }
  }

  async function sendInteractive(kind: ShellInput["kind"], value: string) {
    const result = await updateLinuxShell(session, { kind, value });
    accept(result);
    if ("output" in result && ["line", "text", "complete"].includes(kind)) {
      setCommand("");
    }
  }

  async function send(kind: ShellInput["kind"], value = "") {
    if (!session) {
      if (kind === "clear") {
        setTranscript("");
      }
      return;
    }
    if (locked.current) {
      setError("Another terminal request is active. Your input has not been sent.");
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      await polling.current;
      if (!interactive) {
        await sendArch(kind, value);
      } else {
        await sendInteractive(kind, value);
      }
    } catch {
      setError("Connection failed. Check the terminal before retrying.");
    } finally {
      locked.current = false;
      setBusy(false);
      requestAnimationFrame(() => input.current?.focus());
    }
  }

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (!interactive || busy || !session) {
      return;
    }
    const key = terminalShortcut(event, !command);
    if (!key) {
      return;
    }
    event.preventDefault();
    if (key === "Tab" && command) {
      void send("complete", command);
    } else {
      void send("key", key);
    }
  }

  function chooseCommand(value: string) {
    setCommand(value);
    setScriptMode(false);
    requestAnimationFrame(() => input.current?.focus());
  }

  return (
    <section
      aria-label="Linux Terminal"
      className="mt-6 overflow-hidden rounded-xl bg-slate-950 text-slate-100"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-700 px-4 py-3">
        <h2 className="mr-auto text-lg font-bold">Linux Terminal</h2>
        <select
          aria-label="Linux environment"
          value={profile}
          disabled={busy || !!session}
          onChange={(event) => setProfile(event.target.value as LinuxProfile)}
          className="rounded-md border border-slate-500 bg-slate-900 px-3 py-2 text-sm"
        >
          {Object.entries(linuxProfiles).map(([value, item]) => (
            <option key={value} value={value}>
              {item.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy || !!session}
          onClick={start}
          className="rounded-md bg-green-700 px-3 py-2 text-sm font-bold disabled:opacity-50"
        >
          Start session
        </button>
        <button
          type="button"
          disabled={busy || !session}
          onClick={stop}
          className="rounded-md border border-slate-500 px-3 py-2 text-sm disabled:opacity-50"
        >
          End session
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void send("clear")}
          className="rounded-md border border-slate-500 px-3 py-2 text-sm"
        >
          Clear output
        </button>
        <button
          type="button"
          disabled={busy || !session || !interactive}
          onClick={() => void send("refresh")}
          className="rounded-md border border-slate-500 px-3 py-2 text-sm disabled:opacity-50"
        >
          Refresh
        </button>
      </div>
      <p className="px-4 pt-3 text-xs text-slate-400">
        {linuxProfiles[profile].description}
      </p>
      <pre
        ref={consoleRef}
        className="h-96 overflow-auto whitespace-pre p-4 font-mono text-sm text-green-200"
      >
        {transcript}
      </pre>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send("line", command);
        }}
        className="flex flex-wrap items-center gap-2 border-t border-slate-700 px-4 py-3 font-mono text-sm"
      >
        <input
          ref={input}
          aria-label="Linux command"
          value={command}
          disabled={busy || !session}
          maxLength={4000}
          spellCheck={false}
          autoComplete="off"
          placeholder={
            profile === "powershell" ? "PowerShell cmdlet or input" : "Command or interactive input"
          }
          onChange={(event) => setCommand(event.target.value)}
          onKeyDown={handleKeys}
          className="min-w-0 flex-1 bg-transparent text-white outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={busy || !session}
          className="rounded-md bg-slate-700 px-3 py-2 disabled:opacity-50"
        >
          Run / Enter
        </button>
        <button
          type="button"
          disabled={busy || !session || !command || !interactive}
          onClick={() => void send("text", command)}
          className="rounded-md bg-slate-700 px-3 py-2 disabled:opacity-50"
        >
          Send text
        </button>
      </form>
      <div className="flex flex-wrap gap-2 px-4 pb-3">
        {keyButtons.map(([label, key]) => (
          <button
            key={key}
            type="button"
            disabled={busy || !session || !interactive}
            onClick={() => void send("key", key)}
            className="rounded border border-slate-600 px-2 py-1 text-xs disabled:opacity-50"
          >
            {label}
          </button>
        ))}
      </div>
      {profile === "powershell" && (
        <>
          <div className="flex flex-wrap gap-2 px-4 pb-3">
            <button
              type="button"
              aria-expanded={scriptMode}
              onClick={() => setScriptMode((old) => !old)}
              className="rounded border border-slate-600 px-3 py-1 text-sm"
            >
              Script editor
            </button>
          </div>
          {scriptMode && (
            <div className="mx-4 mb-3 space-y-2">
              <textarea
                aria-label="PowerShell script"
                value={script}
                onChange={(event) => setScript(event.target.value)}
                maxLength={16000}
                spellCheck={false}
                rows={8}
                placeholder="# Write a multiline PowerShell script"
                className="w-full rounded border border-slate-600 bg-slate-900 p-3 font-mono text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setScript(exampleScript)}
                  className="rounded border border-slate-600 px-3 py-1 text-sm"
                >
                  Load example
                </button>
                <button
                  type="button"
                  disabled={busy || !session || !script.trim()}
                  onClick={() => void send("script", script)}
                  className="rounded bg-blue-700 px-3 py-1 text-sm disabled:opacity-50"
                >
                  Run script
                </button>
              </div>
            </div>
          )}
          <PowerShellGuide onChoose={chooseCommand} />
        </>
      )}
      <p role="status" className="px-4 pb-3 text-xs text-slate-400">
        {error || (session ? "Linux session active" : "Session stopped")}
        {" · " + linuxProfiles[profile].label + " · Network disabled · Five-minute session"}
      </p>
    </section>
  );
}

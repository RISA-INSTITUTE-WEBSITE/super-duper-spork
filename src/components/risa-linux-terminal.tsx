"use client";

import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";

import {
  backupPowerShellGit,
  restorePowerShellGit,
  testPowerShellProject,
  endLinuxSession,
  executePowerShellProject,
  runLinuxCommand,
  startLinuxSession,
  suggestPowerShell,
  updateLinuxShell,
  validatePowerShellScript,
} from "@/app/workspace/linux-actions";
import { updateNativeScreen } from "@/app/workspace/native-terminal-actions";
import type { NativeInput } from "@/lib/risa-native-terminal";
import { NativeTerminalScreen } from "@/components/risa-native-terminal-screen";
import { TerminalCountdown, TerminalDisplay } from "@/components/risa-terminal-display";
import { useTerminalPoll } from "@/components/use-risa-terminal-poll";
import { terminalSizes, type TerminalSize } from "@/lib/risa-terminal-display";
import { PowerShellIde } from "@/components/risa-powershell-ide";
import { PowerShellGuide } from "@/components/risa-powershell-guide";
import { linuxProfiles, type LinuxProfile } from "@/lib/risa-linux-profiles";
import type { ShellInput } from "@/lib/risa-linux-interactive";
import type { ProjectScript } from "@/lib/risa-powershell-project";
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

function terminalControlState(busy: boolean, session: string, interactive: boolean) {
  const unavailable = busy || !session;
  return {
    unavailable,
    startDisabled: busy || !!session,
    interactiveDisabled: unavailable || !interactive,
  };
}

function powerShellState(profile: LinuxProfile, session: string, transcript: string) {
  return {
    ready: !!session && profile === "powershell",
    debugging: !!session && /\[DBG\]:[^\n]*>>\s*$/.test(transcript),
  };
}

function terminalStatus(error: string, session: string) {
  return error || (session ? "Linux session active" : "Session stopped");
}

export function LinuxTerminal({ active }: { active: boolean }) {
  const [profile, setProfile] = useState<LinuxProfile>("ubuntu");
  const interactive = linuxProfiles[profile].interactive;
  const [session, setSession] = useState("");
  const [expires, setExpires] = useState(0);
  const [command, setCommand] = useState("");
  const [scriptMode, setScriptMode] = useState(false);
  const [transcript, setTranscript] = useState("Start an isolated Linux session.");
  const [error, setError] = useState("");
  const [testOutput, setTestOutput] = useState("");
  const [gitNotice, setGitNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const polling = useRef<Promise<void> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [live, setLive] = useState(true);
  const [nativeScreen, setNativeScreen] = useState(false);
  const [screenSize, setScreenSize] = useState<TerminalSize>("standard");
  const [refreshError, setRefreshError] = useState("");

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

  const onPollOutput = useCallback((output: string) => {
    setTranscript(output);
    setRefreshError("");
  }, []);

  const onPollError = useCallback((message: string, ended: boolean) => {
    setRefreshError(message);
    if (ended) {
      setSession("");
      setError(message);
    }
  }, []);

  useTerminalPoll({
    enabled: [active, interactive, live, !nativeScreen].every(Boolean),
    session,
    locked,
    polling,
    onOutput: onPollOutput,
    onError: onPollError,
  });

  async function start() {
    if (locked.current) {
      return;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    setTranscript("Starting Linux sandbox…");
    setRefreshError("");
    setScreenSize("standard");
    setNativeScreen(false);
    setCommand("");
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
      setRefreshError("");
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

  async function sendInteractive(kind: ShellInput["kind"], value: string, line?: number) {
    const result = await updateLinuxShell(session, { kind, value, line });
    accept(result);
    if ("output" in result && kind === "resize") {
      setScreenSize(value as TerminalSize);
    }
    if ("output" in result && ["line", "text", "complete"].includes(kind)) {
      setCommand("");
    }
  }

  async function send(kind: ShellInput["kind"], value = "", line?: number) {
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
        await sendInteractive(kind, value, line);
      }
    } catch {
      setError("Connection failed. Check the terminal before retrying.");
    } finally {
      locked.current = false;
      setBusy(false);
      requestAnimationFrame(() => input.current?.focus());
    }
  }

  const checkScript = useCallback(
    async (source: string) => {
      if (!session || locked.current) {
        return { error: "Terminal is busy or stopped." };
      }
      locked.current = true;
      setBusy(true);
      try {
        await polling.current;
        return await validatePowerShellScript(session, source);
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [session],
  );

  const suggestScript = useCallback(
    async (source: string, cursor: number) => {
      if (!session || locked.current) {
        return { error: "Terminal is busy or stopped." };
      }
      locked.current = true;
      setBusy(true);
      try {
        await polling.current;
        return await suggestPowerShell(session, source, cursor);
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [session],
  );

  async function executeProject(scripts: ProjectScript[], entry: string, run: boolean) {
    if (!session || locked.current) {
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      await polling.current;
      accept(await executePowerShellProject(session, scripts, { entry, run }));
    } catch {
      setError("Project request failed. Check the terminal before retrying.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function projectTask(task: () => Promise<void>) {
    if (!session || locked.current) {
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      await polling.current;
      await task();
    } catch {
      setError("Project operation failed.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function gitTask(restore: boolean) {
    void projectTask(async () => {
      if (restore) {
        accept(await restorePowerShellGit(session));
      } else {
        const result = await backupPowerShellGit(session);
        setGitNotice(
          "error" in result
            ? (result.error ?? "Git backup failed.")
            : "Committed Git history backed up.",
        );
      }
    });
  }

  function runTests(scripts: ProjectScript[], entry: string) {
    void projectTask(async () => {
      const result = await testPowerShellProject(session, scripts, entry);
      if ("output" in result) {
        setTestOutput(
          (result.exitCode === 0 ? "PASS" : "FAIL") +
            " (exit " +
            result.exitCode +
            ")\n" +
            result.output,
        );
      } else {
        setTestOutput(result.error ?? "Tests failed to start.");
      }
    });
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

  const requestNative = useCallback(
    async (input: NativeInput) => {
      if (locked.current) {
        return { error: "Another terminal request is active." };
      }
      locked.current = true;
      try {
        await polling.current;
        return await updateNativeScreen(session, input);
      } finally {
        locked.current = false;
      }
    },
    [session],
  );

  const controls = terminalControlState(busy, session, interactive);
  const showNative = [nativeScreen, Boolean(session), interactive].every(Boolean);
  const powershell = powerShellState(profile, session, transcript);
  const editorActive = [active, scriptMode, profile === "powershell"].every(Boolean);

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
          disabled={controls.startDisabled}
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
          disabled={controls.startDisabled}
          onClick={start}
          className="rounded-md bg-green-700 px-3 py-2 text-sm font-bold disabled:opacity-50"
        >
          Start session
        </button>
        <button
          type="button"
          disabled={controls.unavailable}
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
          disabled={controls.interactiveDisabled}
          onClick={() => void send("refresh")}
          className="rounded-md border border-slate-500 px-3 py-2 text-sm disabled:opacity-50"
        >
          Refresh
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 px-4 pt-3 text-xs text-slate-400">
        <TerminalCountdown expires={expires} active={!!session} />
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={live}
            disabled={!interactive}
            onChange={(event) => setLive(event.target.checked)}
          />{" "}
          Live output
        </label>
        <label className="flex items-center gap-1">
          Screen
          <select
            aria-label="Native terminal size"
            value={screenSize}
            disabled={controls.interactiveDisabled}
            onChange={(event) => void send("resize", event.target.value)}
            className="rounded bg-slate-900 p-1"
          >
            {Object.entries(terminalSizes).map(([value, size]) => (
              <option key={value} value={value}>
                {size.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="px-4 pt-3 text-xs text-slate-400">
        {linuxProfiles[profile].description}
      </p>
      <div className="px-4 py-2">
        <button
          type="button"
          disabled={controls.interactiveDisabled}
          aria-pressed={nativeScreen}
          onClick={() => setNativeScreen((old) => !old)}
          className="rounded border border-slate-600 px-3 py-1 text-xs disabled:opacity-50"
        >
          {nativeScreen ? "Show transcript" : "Native terminal screen"}
        </button>
      </div>
      {showNative ? (
        <NativeTerminalScreen
          enabled={[active, live].every(Boolean)}
          busy={busy}
          request={requestNative}
          onEnded={onPollError}
        />
      ) : (
        <TerminalDisplay transcript={transcript} />
      )}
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
          disabled={controls.unavailable}
          maxLength={4000}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          placeholder={
            profile === "powershell"
              ? "PowerShell cmdlet or input"
              : "Command or interactive input"
          }
          onChange={(event) => setCommand(event.target.value)}
          onKeyDown={handleKeys}
          className="min-w-0 flex-1 bg-transparent text-white outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={controls.unavailable}
          className="rounded-md bg-slate-700 px-3 py-2 disabled:opacity-50"
        >
          Run / Enter
        </button>
        <button
          type="button"
          disabled={controls.interactiveDisabled || !command}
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
            disabled={controls.interactiveDisabled}
            onClick={() => void send("key", key)}
            className="rounded border border-slate-600 px-2 py-1 text-xs disabled:opacity-50"
          >
            {label}
          </button>
        ))}
      </div>
      <div hidden={profile !== "powershell"}>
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
        <div hidden={!scriptMode}>
          <PowerShellIde
            ready={powershell.ready}
            active={editorActive}
            busy={busy}
            debugging={powershell.debugging}
            onRun={(source) => void send("script", source)}
            onDebug={(source, line) => void send("debug", source, line)}
            onCheck={checkScript}
            onProject={(scripts, entry, run) => void executeProject(scripts, entry, run)}
            onTest={runTests}
            onGit={gitTask}
            onSuggest={suggestScript}
            onDebugKey={(key) => void send("line", key)}
          />
        </div>
        {gitNotice && (
          <p role="status" className="mx-4 mb-3 text-xs text-slate-300">
            {gitNotice}
          </p>
        )}
        {testOutput && (
          <div
            role="status"
            aria-label="Test results"
            className="mx-4 mb-3 whitespace-pre-wrap rounded border border-slate-600 p-3 font-mono text-xs"
          >
            {testOutput}
          </div>
        )}
        <PowerShellGuide onChoose={chooseCommand} />
      </div>
      {refreshError && (
        <p role="status" className="px-4 pb-2 text-xs text-amber-300">
          {refreshError}
        </p>
      )}
      <p role="status" className="px-4 pb-3 text-xs text-slate-400">
        {terminalStatus(error, session)}
        {" · " +
          linuxProfiles[profile].label +
          " · Network disabled · Five-minute session"}
      </p>
    </section>
  );
}

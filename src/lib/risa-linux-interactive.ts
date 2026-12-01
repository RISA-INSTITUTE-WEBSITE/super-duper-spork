import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";

import {
  isTerminalSize,
  terminalSizes,
  type TerminalSize,
} from "./risa-terminal-display";
import type { LinuxProfile } from "./risa-linux-profiles";

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;
export type ShellInput = {
  kind:
    | "line"
    | "text"
    | "key"
    | "refresh"
    | "clear"
    | "script"
    | "complete"
    | "debug"
    | "resize";
  line?: number;
  value: string;
};

const keys = [
  "Enter",
  "Escape",
  "Tab",
  "BSpace",
  "Up",
  "Down",
  "Left",
  "Right",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "C-c",
  "C-d",
  "C-x",
  "C-o",
  "C-z",
  "C-l",
  "C-a",
  "C-e",
  "C-r",
  "C-s",
  "C-w",
  "C-u",
];

export function isShellInput(input: unknown): input is ShellInput {
  if (!input || typeof input !== "object") {
    return false;
  }
  const { kind, value, line } = input as Partial<ShellInput>;
  if (typeof value !== "string" || value.includes("\0")) {
    return false;
  }
  if (kind === "resize") {
    return isTerminalSize(value);
  }
  if (kind === "debug") {
    return validDebugInput(value, line);
  }
  const limit = kind === "script" ? 16_000 : 4000;
  return value.length <= limit && validInputKind(kind, value);
}

function validDebugInput(value: string, line: unknown): boolean {
  return (
    value.length <= 16_000 &&
    value.trim().length > 0 &&
    typeof line === "number" &&
    Number.isInteger(line) &&
    line >= 1 &&
    line <= value.split("\n").length
  );
}

function validInputKind(kind: unknown, value: string): boolean {
  switch (kind) {
    case "line":
    case "text":
    case "complete":
      return true;
    case "script":
      return value.trim().length > 0;
    case "key":
      return keys.includes(value);
    case "refresh":
    case "clear":
      return value === "";
    default:
      return false;
  }
}

const tmux = "tmux -L risa-terminal";
const target = " -t risa:0.0";
const capture = tmux + " capture-pane -p" + target + " -S -120";
const send = tmux + " send-keys" + target;

export function shellStartup(profile: LinuxProfile): string {
  const executable =
    profile === "powershell"
      ? 'env POWERSHELL_TELEMETRY_OPTOUT=1 "$HOME/.local/risa-powershell/pwsh" -NoLogo -NoProfile'
      : "bash --noprofile --norc -i";
  return [
    tmux + " -f /dev/null new-session -d -x 100 -y 30 -s risa",
    "'" + executable + "'",
    "&& " + tmux + " set-option -t risa status off",
    "&& sleep 0.6 && " + capture,
  ].join(" ");
}

function scriptCommand(): string {
  return [
    "file=$(mktemp /tmp/risa-script-XXXXXXXX.ps1)",
    'printf "%s" "$1" > "$file"',
    send + ' -l -- ". $file"',
    send + " Enter",
  ].join(" && ");
}

function debugCommand(): string {
  return [
    "file=$(mktemp /tmp/risa-debug-XXXXXXXX.ps1)",
    'printf "%s" "$1" > "$file"',
    send + " -l -- \"Set-PSBreakpoint -Script '$file' -Line $2 | Out-Null; . '$file'\"",
    send + " Enter",
  ].join(" && ");
}

export function resizeArguments(size: TerminalSize): string[] {
  const { columns, rows } = terminalSizes[size];
  return [
    tmux +
      " resize-window -t risa:0 -x " +
      columns +
      " -y " +
      rows +
      " && sleep 0.2 && " +
      capture,
  ];
}

export function shellArguments(input: ShellInput): string[] {
  let script: string;
  switch (input.kind) {
    case "line":
      script = send + ' -l -- "$1" && ' + send + " Enter";
      break;
    case "text":
      script = send + ' -l -- "$1"';
      break;
    case "complete":
      script = send + ' -l -- "$1" && ' + send + " Tab";
      break;
    case "debug":
      return [
        debugCommand() + " && sleep 0.2 && " + capture,
        "risa-shell",
        input.value,
        String(input.line),
      ];
    case "script":
      script = scriptCommand();
      break;
    case "key":
      script = send + ' "$1"';
      break;
    case "clear":
      script = send + " C-l && " + tmux + " clear-history" + target;
      break;
    case "resize":
      return resizeArguments(input.value as TerminalSize);
    case "refresh":
      return [capture];
  }
  return [script + " && sleep 0.2 && " + capture, "risa-shell", input.value];
}

export async function initializeLinuxShell(
  config: Config,
  id: string,
  profile: LinuxProfile = "ubuntu",
) {
  const result = await runSandboxBash(config, id, [shellStartup(profile)]);
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError("Unable to initialize the selected interactive shell.");
  }
  return result.output;
}

export async function interactLinuxShell(config: Config, id: string, input: ShellInput) {
  const result = await runSandboxBash(config, id, shellArguments(input));
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError(
      "Interactive shell closed or unavailable. Start a new session.",
      true,
    );
  }
  return { output: result.output };
}

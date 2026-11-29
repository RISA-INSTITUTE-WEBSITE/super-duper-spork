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
const target = " -t...[truncated]
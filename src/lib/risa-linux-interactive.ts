import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;
export type ShellInput = {
  kind: "line" | "text" | "key" | "refresh" | "clear";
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
  const { kind, value } = input as Partial<ShellInput>;
  if (typeof value !== "string" || value.length > 4000 || value.includes("\0")) {
    return false;
  }
  return validInputKind(kind, value);
}

function validInputKind(kind: unknown, value: string): boolean {
  switch (kind) {
    case "line":
    case "text":
      return true;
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

const init = [
  tmux + " -f /dev/null new-session -d -x 100 -y 30 -s risa",
  "'bash --noprofile --norc -i'",
  "&& " + tmux + " set-option -t risa status off",
  "&& sleep 0.2 && " + capture,
].join(" ");

export function shellArguments(input: ShellInput): string[] {
  let script: string;
  switch (input.kind) {
    case "line":
      script = send + ' -l -- "$1" && ' + send + " Enter";
      break;
    case "text":
      script = send + ' -l -- "$1"';
      break;
    case "key":
      script = send + ' "$1"';
      break;
    case "clear":
      script = send + " C-l && " + tmux + " clear-history" + target;
      break;
    case "refresh":
      return [capture];
  }
  return [script + " && sleep 0.2 && " + capture, "risa-shell", input.value];
}

export async function initializeLinuxShell(config: Config, id: string) {
  const result = await runSandboxBash(config, id, [init]);
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError("Unable to initialize the interactive Bash shell.");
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

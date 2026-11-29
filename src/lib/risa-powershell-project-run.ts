import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";
import { type ProjectScript } from "./risa-powershell-project";

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;

export function projectRunArguments(
  scripts: ProjectScript[],
  entry: string,
  run: boolean,
) {
  const command = [
    'entry="$1"; mode="$2"; shift 2',
    "dir=$(mktemp -d /tmp/risa-project-XXXXXXXX) || exit 1",
    'while [ "$#" -gt 0 ]; do printf "%s" "$2" > "$dir/$1" || exit 1; shift 2; done',
    'printf "%s" "$dir" > /tmp/risa-active-project || exit 1',
    "if [ \"$mode\" = run ]; then action=\"Set-Location '$dir'; . '$dir/$entry'\"; else action=\"Set-Location '$dir'\"; fi",
    'tmux -L risa-terminal send-keys -t risa:0.0 -l -- "$action" && tmux -L risa-terminal send-keys -t risa:0.0 Enter',
    "sleep 0.3",
    "tmux -L risa-terminal capture-pane -p -t risa:0.0 -S -120",
  ].join("\n");
  return [
    command,
    "risa-project",
    entry,
    run ? "run" : "stage",
    ...scripts.flatMap((item) => [item.name, item.source]),
  ];
}

export async function runPowerShellProject(
  config: Config,
  id: string,
  { scripts, entry, run }: { scripts: ProjectScript[]; entry: string; run: boolean },
) {
  const result = await runSandboxBash(
    config,
    id,
    projectRunArguments(scripts, entry, run),
  );
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError("Project could not be prepared in the guest.");
  }
  return { output: result.output };
}

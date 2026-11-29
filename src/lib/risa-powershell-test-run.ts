import { runSandboxBash, type sandboxConfig } from "./risa-linux-sandbox";
import type { ProjectScript } from "./risa-powershell-project";

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;

export function testRunArguments(scripts: ProjectScript[], entry: string): string[] {
  const script = [
    "set -eu",
    'entry="$1"; shift',
    "dir=$(mktemp -d /tmp/risa-test-XXXXXXXX)",
    "trap 'rm -rf -- \"$dir\"' EXIT",
    'while [ "$#" -gt 0 ]; do printf "%s" "$2" > "$dir/$1"; shift 2; done',
    'cd "$dir"',
    'RISA_TEST_ENTRY="$dir/$entry" POWERSHELL_TELEMETRY_OPTOUT=1 "$HOME/.local/risa-powershell/pwsh" -NoLogo -NoProfile -NonInteractive -Command ' +
      "'$ErrorActionPreference = \"Stop\"; try { . $env:RISA_TEST_ENTRY; exit 0 } catch { Write-Error $_ -ErrorAction Continue; exit 1 }'",
  ].join("\n");
  return [
    script,
    "risa-test",
    entry,
    ...scripts.flatMap((item) => [item.name, item.source]),
  ];
}

export async function runPowerShellTests(
  config: Config,
  id: string,
  { scripts, entry }: { scripts: ProjectScript[]; entry: string },
) {
  return runSandboxBash(config, id, testRunArguments(scripts, entry));
}

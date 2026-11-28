import { LinuxRuntimeError, runSandboxBash, type sandboxConfig } from "./risa-linux-sandbox";
import { isPowerShellSource } from "./risa-powershell-diagnostics";

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;
export type Completion = { text: string; label: string; kind: string };
export type CompletionResult = { start: number; length: number; matches: Completion[] };

export function validCompletion(source: unknown, cursor: unknown): boolean {
  return (
    isPowerShellSource(source) &&
    typeof cursor === "number" &&
    Number.isInteger(cursor) &&
    cursor >= 0 &&
    cursor <= source.length
  );
}

const psCommand = [
  "$c=[System.Management.Automation.CommandCompletion]::CompleteInput($env:RISA_PS_SOURCE,[int]$env:RISA_PS_CURSOR,$null);",
  "ConvertTo-Json -Compress -Depth 4 -InputObject @{start=$c.ReplacementIndex;length=$c.ReplacementLength;",
  "matches=@($c.CompletionMatches | Select-Object -First 15 | ForEach-Object {",
  "@{text=$_.CompletionText;label=$_.ListItemText;kind=$_.ResultType.ToString()} })}",
].join(" ");

export function completionArguments(source: string, cursor: number): string[] {
  const command =
    'RISA_PS_SOURCE="$1" RISA_PS_CURSOR="$2" POWERSHELL_TELEMETRY_OPTOUT=1 "$HOME/.local/risa-powershell/pwsh" -NoLogo -NoProfile -NonInteractive -Command ' +
    "'" + psCommand + "'";
  return [command, "risa-completion", source, String(cursor)];
}

function validMatch(item: unknown): item is Completion {
  if (!item || typeof item !== "object") {
    return false;
  }
  const match = item as Partial<Completion>;
  return (
    typeof match.text === "string" &&
    typeof match.label === "string" &&
    typeof match.kind === "string"
  );
}

export function applyCompletion(source: string, result: CompletionResult, text: string): string {
  return source.slice(0, result.start) + text + source.slice(result.start + result.length);
}

function validResult(value: unknown, size: number): value is CompletionResult {
  if (!value || typeof value !== "object") {
    return false;
  }
  const result = value as CompletionResult;
  return (
    Number.isInteger(result.start) &&
    Number.isInteger(result.length) &&
    result.start >= 0 &&
    result.length >= 0 &&
    result.start + result.length <= size &&
    Array.isArray(result.matches) &&
    result.matches.length <= 15 &&
    result.matches.every(validMatch)
  );
}

export async function completePowerShellSource(
  config: Config,
  id: string,
  source: string,
  cursor: number,
) {
  const result = await runSandboxBash(config, id, completionArguments(source, cursor));
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError("PowerShell completion could not finish.");
  }
  const parsed: unknown = JSON.parse(result.output);
  if (!validResult(parsed, source.length)) {
    throw new LinuxRuntimeError("Invalid completion response.");
  }
  return parsed;
}

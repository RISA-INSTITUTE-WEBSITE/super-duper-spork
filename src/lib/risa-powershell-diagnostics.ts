import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";

export type ScriptDiagnostic = { line: number; column: number; message: string };
type Config = NonNullable<ReturnType<typeof sandboxConfig>>;

export function isPowerShellSource(value: unknown): value is string {
  return typeof value === "string" && value.length <= 16_000 && !value.includes("\0");
}

const parseCommand = [
  "$t=$null; $e=$null;",
  "[void][System.Management.Automation.Language.Parser]::ParseFile($env:RISA_PS_FILE,[ref]$t,[ref]$e);",
  "ConvertTo-Json -Compress -InputObject @($e | Select-Object -First 30 | ForEach-Object {",
  "@{line=$_.Extent.StartLineNumber; column=$_.Extent.StartColumnNumber;",
  "message=$_.Message.Substring(0,[Math]::Min(300,$_.Message.Length))} })",
].join(" ");

export function diagnosticArguments(source: string): string[] {
  const command = [
    "file=$(mktemp /tmp/risa-check-XXXXXXXX.ps1)",
    "trap 'rm -f \"$file\"' EXIT",
    'printf "%s" "$1" > "$file"',
    'RISA_PS_FILE="$file" POWERSHELL_TELEMETRY_OPTOUT=1 "$HOME/.local/risa-powershell/pwsh" -NoLogo -NoProfile -NonInteractive -Command ' +
      "'" +
      parseCommand +
      "'",
  ].join(" && ");
  return [command, "risa-parser", source];
}

function isDiagnostic(item: unknown): item is ScriptDiagnostic {
  if (!item || typeof item !== "object") {
    return false;
  }
  const value = item as Partial<ScriptDiagnostic>;
  return (
    Number.isInteger(value.line) &&
    Number.isInteger(value.column) &&
    typeof value.message === "string"
  );
}

export async function checkPowerShellSource(config: Config, id: string, source: string) {
  const result = await runSandboxBash(config, id, diagnosticArguments(source));
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError("PowerShell syntax check could not complete.");
  }
  const diagnostics: unknown = JSON.parse(result.output);
  if (!Array.isArray(diagnostics) || !diagnostics.every(isDiagnostic)) {
    throw new LinuxRuntimeError("Invalid parser response.");
  }
  return diagnostics as ScriptDiagnostic[];
}

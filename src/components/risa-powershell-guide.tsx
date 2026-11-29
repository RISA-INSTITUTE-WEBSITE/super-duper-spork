"use client";

const examples = [
  ["Files", "Get-ChildItem -Force"],
  ["Location", "Get-Location"],
  ["Processes", "Get-Process | Select-Object -First 10 Name, Id"],
  ["Cmdlets", "Get-Command -CommandType Cmdlet | Select-Object -First 20"],
  ["Syntax", "Get-Command Get-ChildItem -Syntax"],
  ["Help", "Get-Help Get-ChildItem"],
  ["Version", "$PSVersionTable"],
  ["Modules", "Get-Module -ListAvailable"],
  ["Loaded modules", "Get-Module"],
  ["Installed packages", "Get-InstalledPSResource"],
  ["Package repositories", "Get-PSResourceRepository"],
  ["Package manager syntax", "Get-Command Install-PSResource -Syntax"],
  ["Remove loaded utility module", "Remove-Module Microsoft.PowerShell.Utility"],
  ["Import utility module", "Import-Module Microsoft.PowerShell.Utility"],
  ["Git init", "git init"],
  ["Git status", "git status"],
  ["Git diff", "git diff"],
  ["Git stage", "git add -- *.ps1"],
  [
    "Git commit",
    "git -c user.name=RISA -c user.email=local@risa.invalid commit -m 'Practice checkpoint'",
  ],
  ["Git history", "git log --oneline -10"],
] as const;

export const exampleScript = [
  "$numbers = 1..5",
  "function Get-Square([int]$n) {",
  "    $n * $n",
  "}",
  "$numbers | ForEach-Object { Get-Square $_ }",
].join("\n");

export function PowerShellGuide({ onChoose }: { onChoose: (command: string) => void }) {
  return (
    <details className="mx-4 mb-3 rounded border border-slate-700 p-3 text-xs">
      <summary className="cursor-pointer font-semibold">PowerShell command guide</summary>
      <div className="mt-3 flex flex-wrap gap-2">
        {examples.map(([label, command]) => (
          <button
            key={label}
            type="button"
            onClick={() => onChoose(command)}
            className="rounded border border-slate-600 px-2 py-1"
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-slate-400">
        Choose a command to edit before running. Get-Command -Syntax works offline;
        Get-Help may have only partial documentation.
      </p>
    </details>
  );
}

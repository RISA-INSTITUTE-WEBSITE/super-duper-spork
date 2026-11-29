export type ProjectScript = { name: string; source: string };
export const projectStorageKey = "risa-powershell-project-v1";

export function validScriptName(name: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,75}\.ps1$/i.test(name);
}

export function validScript(value: unknown): value is ProjectScript {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Partial<ProjectScript>;
  return (
    typeof item.name === "string" &&
    validScriptName(item.name) &&
    typeof item.source === "string" &&
    item.source.length <= 16_000 &&
    !item.source.includes("\0")
  );
}

export function parseProject(raw: string | null): ProjectScript[] {
  if (!raw) {
    return [];
  }
  const value: unknown = JSON.parse(raw);
  if (!validProject(value)) {
    throw new Error("Invalid local project.");
  }
  return value;
}

export function saveProjectScript(
  scripts: ProjectScript[],
  script: ProjectScript,
): ProjectScript[] {
  if (!validScript(script)) {
    throw new Error(
      "Use a valid .ps1 filename and a script of at most 16,000 characters.",
    );
  }
  const updated = scripts.filter(
    (item) => item.name.toLowerCase() !== script.name.toLowerCase(),
  );
  if (updated.length >= 30) {
    throw new Error("The local project supports up to 30 scripts.");
  }
  return [...updated, script].sort((a, b) => a.name.localeCompare(b.name));
}

export function validProject(value: unknown): value is ProjectScript[] {
  if (!Array.isArray(value) || value.length > 30 || !value.every(validScript)) {
    return false;
  }
  return new Set(value.map((item) => item.name.toLowerCase())).size === value.length;
}

export function validProjectRun(
  scripts: unknown,
  entry: unknown,
): scripts is ProjectScript[] {
  return (
    validProject(scripts) &&
    typeof entry === "string" &&
    scripts.some((item) => item.name === entry) &&
    scripts.reduce((total, item) => total + item.source.length, 0) <= 64_000
  );
}

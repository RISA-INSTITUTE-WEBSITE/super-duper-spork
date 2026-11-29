import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;
export function validGitBundle(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 20_000 &&
    value.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

const readProject = [
  "dir=$(cat /tmp/risa-active-project) || exit 1",
  'case "$dir" in /tmp/risa-project-*) ;; *) exit 1 ;; esac',
].join("\n");

export function gitBackupArguments(): string[] {
  return [
    [
      "set -eu",
      readProject,
      "bundle=$(mktemp /tmp/risa-bundle-XXXXXXXX)",
      "trap 'rm -f \"$bundle\"' EXIT",
      'git -C "$dir" bundle create "$bundle" --all >/dev/null 2>&1',
      'test "$(wc -c < "$bundle")" -le 15000',
      'base64 -w0 "$bundle"',
    ].join("\n"),
  ];
}

export function gitRestoreArguments(bundle: string): string[] {
  return [
    [
      "set -eu",
      "bundle=$(mktemp /tmp/risa-bundle-XXXXXXXX)",
      "trap 'rm -f \"$bundle\"' EXIT",
      'printf "%s" "$1" | base64 -d > "$bundle"',
      "dir=$(mktemp -d /tmp/risa-project-XXXXXXXX)",
      'git clone --quiet --mirror -- "$bundle" "$dir/.git"',
      'git --git-dir="$dir/.git" config core.bare false',
      'git -C "$dir" remote remove origin',
      'git -C "$dir" reset --hard HEAD >/dev/null',
      'printf "%s" "$dir" > /tmp/risa-active-project',
      "tmux -L risa-terminal send-keys -t risa:0.0 -l -- \"Set-Location '$dir'\"",
      "tmux -L risa-terminal send-keys -t risa:0.0 Enter",
      "sleep 0.3",
      "tmux -L risa-terminal capture-pane -p -t risa:0.0 -S -120",
    ].join("\n"),
    "risa-git",
    bundle,
  ];
}

export async function exportGitBundle(config: Config, id: string) {
  const result = await runSandboxBash(config, id, gitBackupArguments());
  const bundle = result.output.trim();
  if (result.exitCode !== 0 || !validGitBundle(bundle)) {
    throw new LinuxRuntimeError(
      "Open a staged project and commit first. Git backup limit is 15 KB.",
    );
  }
  return bundle;
}

export async function restoreGitBundle(config: Config, id: string, bundle: string) {
  const result = await runSandboxBash(config, id, gitRestoreArguments(bundle));
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError("Git backup could not be restored.");
  }
  return { output: result.output };
}

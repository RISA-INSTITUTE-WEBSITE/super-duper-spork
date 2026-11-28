import { createHmac, timingSafeEqual } from "node:crypto";

import { isLinuxProfile, linuxProfiles, type LinuxProfile } from "./risa-linux-profiles";

export const sessionDuration = 300_000;

type LinuxSession = { id: string; user: string; expires: number; profile?: LinuxProfile };

export function signLinuxSession(data: LinuxSession, secret: string): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}

function validSession(data: LinuxSession, user: string): boolean {
  return (
    data.user === user &&
    Number.isFinite(data.expires) &&
    data.expires > Date.now() &&
    typeof data.id === "string" &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(data.id) &&
    (data.profile === undefined || isLinuxProfile(data.profile))
  );
}

export function verifyLinuxSessionDetails(
  value: string,
  user: string,
  secret: string,
): LinuxSession | null {
  if (value.length > 1024) {
    return null;
  }
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra !== undefined) {
    return null;
  }
  const expected = createHmac("sha256", secret).update(payload).digest();
  try {
    const actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return null;
    }
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return validSession(data, user) ? data : null;
  } catch {
    return null;
  }
}

export function verifyLinuxSession(
  value: string,
  user: string,
  secret: string,
): string | null {
  return verifyLinuxSessionDetails(value, user, secret)?.id ?? null;
}

export function sandboxConfig(requestToken?: string | null) {
  const token = requestToken || process.env.VERCEL_OIDC_TOKEN;
  const secret = process.env.RISA_LINUX_SESSION_SECRET;
  if (!token || !secret || secret.length < 32) {
    return null;
  }
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    if (typeof claims.owner_id !== "string" || typeof claims.project_id !== "string") {
      return null;
    }
    return { token, secret, team: claims.owner_id, project: claims.project_id };
  } catch {
    return null;
  }
}

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;

export class LinuxRuntimeError extends Error {
  constructor(
    message: string,
    readonly sessionEnded = false,
  ) {
    super(message);
  }
}

async function request(config: Config, path: string, body: object) {
  const url = new URL(path, "https://api.vercel.com");
  url.searchParams.set("teamId", config.team);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + config.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new LinuxRuntimeError(
      "Sandbox request failed (HTTP " + response.status + ").",
      response.status === 404 || response.status === 410,
    );
  }
  return response;
}

export function linuxRuntimeSource(profile: LinuxProfile) {
  if (profile !== "powershell") {
    return { image: linuxProfiles[profile].image };
  }
  const snapshotId = process.env.RISA_POWERSHELL_SNAPSHOT_ID;
  if (!snapshotId || !/^(snap_[A-Za-z0-9]{28}|vhs_[a-z0-9]{28})$/.test(snapshotId)) {
    throw new LinuxRuntimeError("PowerShell runtime snapshot is not configured.");
  }
  return { source: { type: "snapshot", snapshotId } };
}

export async function startLinux(
  config: Config,
  profile: LinuxProfile = "ubuntu",
): Promise<string> {
  const response = await request(config, "/v3/sandboxes", {
    projectId: config.project,
    ...linuxRuntimeSource(profile),
    resources: { vcpus: 1 },
    timeout: sessionDuration,
    persistent: false,
    networkPolicy: { mode: "deny-all" },
    ports: [],
  });
  const data = await response.json();
  if (
    typeof data.session?.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(data.session.id)
  ) {
    throw new Error("Invalid sandbox response.");
  }
  return data.session.id;
}

export async function stopLinux(config: Config, id: string) {
  const response = await request(config, "/v2/sandboxes/sessions/" + id + "/stop", {});
  await response.body?.cancel();
}

// This script runs only inside the disposable microVM, never in Next.js.
// A separate Bash process handles each line; the guest filesystem and cwd survive.
const shell = [
  "__risa_state=/tmp/risa-linux-cwd-v2",
  "__risa_initial=$PWD",
  'if [ -s "$__risa_state" ]; then mapfile -d \'\' -t __risa_dirs < "$__risa_state"; if cd -- "${__risa_dirs[0]}" 2>/dev/null; then export OLDPWD="${__risa_dirs[1]:-$PWD}"; else printf "Previous directory unavailable; returned to workspace.\\n" >&2; cd -- "$__risa_initial" || exit 1; fi; fi',
  "trap 'printf \"%s\\0%s\\0\" \"$PWD\" \"${OLDPWD:-$PWD}\" > \"$__risa_state\"' EXIT",
  "eval \"$1\"",
].join("\n");

export async function executeLinux(config: Config, id: string, command: string) {
  return runSandboxBash(config, id, [shell, "risa-terminal", command]);
}

export async function runSandboxBash(config: Config, id: string, args: string[]) {
  const response = await request(config, "/v2/sandboxes/sessions/" + id + "/cmd", {
    command: "bash",
    args: ["-c", ...args],
    env: { TERM: "dumb" },
    sudo: false,
    wait: true,
    logs: true,
    timeout: 10_000,
  });
  if (!response.body) {
    throw new LinuxRuntimeError("Sandbox returned no command response.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let output = "";
  const status: { exitCode: number | null } = { exitCode: null };
  let truncated = false;
  function line(value: string) {
    if (!value.trim()) {
      return;
    }
    if (value.length > 256_000) {
      throw new LinuxRuntimeError("Command output exceeded the safety limit.");
    }
    const entry = JSON.parse(value);
    if (entry.stream === "error") {
      throw new LinuxRuntimeError("Sandbox could not complete the command.");
    }
    if (
      (entry.stream === "stdout" || entry.stream === "stderr") &&
      typeof entry.data === "string"
    ) {
      const remaining = 24_000 - output.length;
      output += entry.data.slice(0, Math.max(0, remaining));
      if (entry.data.length > remaining) {
        truncated = true;
      }
    }
    if (typeof entry.command?.exitCode === "number") {
      status.exitCode = entry.command.exitCode;
    }
  }
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      pending += decoder.decode(chunk.value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const value of lines) {
        line(value);
      }
      if (pending.length > 256_000) {
        throw new LinuxRuntimeError("Command output exceeded the safety limit.");
      }
    }
    line(pending + decoder.decode());
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  if (status.exitCode === null) {
    throw new LinuxRuntimeError("Command did not report an exit status.");
  }
  return {
    output: output + (truncated ? "\n[Output truncated]" : ""),
    exitCode: status.exitCode,
  };
}

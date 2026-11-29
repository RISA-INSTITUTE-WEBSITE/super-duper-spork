"use server";

import { headers } from "next/headers";
import { randomUUID } from "node:crypto";

import {
  initializeLinuxShell,
  interactLinuxShell,
  isShellInput,
  type ShellInput,
} from "@/lib/risa-linux-interactive";
import {
  isLinuxProfile,
  linuxProfiles,
  type LinuxProfile,
} from "@/lib/risa-linux-profiles";
import {
  completePowerShellSource,
  validCompletion,
} from "@/lib/risa-powershell-completion";
import {
  checkPowerShellSource,
  isPowerShellSource,
} from "@/lib/risa-powershell-diagnostics";
import { validProjectRun, type ProjectScript } from "@/lib/risa-powershell-project";
import { runPowerShellProject } from "@/lib/risa-powershell-project-run";
import {
  exportGitBundle,
  restoreGitBundle,
  validGitBundle,
} from "@/lib/risa-powershell-git";
import { runPowerShellTests } from "@/lib/risa-powershell-test-run";
import { requestStudentBackend } from "@/lib/student-auth-api";
import { reserveLabSlot, releaseLabSlot } from "@/lib/risa-lab-capacity";
import { requireAdminSession } from "@/lib/risa-staff-session";
import {
  executeLinux,
  LinuxRuntimeError,
  sandboxConfig,
  sessionDuration,
  signLinuxSession,
  startLinux,
  stopLinux,
  verifyLinuxSessionDetails,
} from "@/lib/risa-linux-sandbox";

async function runtimeSandboxConfig() {
  const requestHeaders = await headers();
  return sandboxConfig(requestHeaders.get("x-vercel-oidc-token"));
}

export async function startLinuxSession(profile: LinuxProfile = "ubuntu") {
  const { identity, token } = await requireAdminSession();
  if (!isLinuxProfile(profile)) {
    return { error: "Invalid Linux environment." };
  }
  const config = await runtimeSandboxConfig();
  if (!config) {
    return {
      error:
        "Linux runtime credentials are unavailable. Check the project OIDC and signing secret.",
    };
  }
  const lease = randomUUID();
  if (!(await reserveLabSlot(token, lease))) {
    return {
      error:
        "Lab capacity unavailable. End your existing session or retry after seven minutes.",
    };
  }
  try {
    const expires = Date.now() + sessionDuration;
    const id = await startLinux(config, profile);
    let output: string;
    try {
      output = linuxProfiles[profile].interactive
        ? await initializeLinuxShell(config, id, profile)
        : "Arch Linux ready. Enter a non-interactive Bash command.";
    } catch (error) {
      await stopLinux(config, id)
        .then(() => releaseLabSlot(token, lease))
        .catch(() => undefined);
      throw error;
    }
    return {
      session: signLinuxSession(
        { id, user: identity.id, expires, profile, lease },
        config.secret,
      ),
      expires,
      output,
    };
  } catch (error) {
    if (error instanceof LinuxRuntimeError) {
      return { error: error.message };
    }
    return {
      error: "Unable to start the Linux sandbox. Check Vercel Sandbox access and limits.",
    };
  }
}

function commandFailure(error: unknown) {
  if (error instanceof LinuxRuntimeError) {
    return { error: error.message, sessionEnded: error.sessionEnded };
  }
  return {
    error: "Command connection failed or timed out. Restart the session if needed.",
    sessionEnded: false,
  };
}

export async function runLinuxCommand(session: string, command: string) {
  const { identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (!config) {
    return { error: "Linux runtime is not configured." };
  }
  if (
    typeof session !== "string" ||
    typeof command !== "string" ||
    command.length > 4000
  ) {
    return { error: "Invalid command or session." };
  }
  const details = verifyLinuxSessionDetails(session, identity.id, config.secret);
  if (!details) {
    return {
      error: "Session expired or invalid. Start a new Linux session.",
      sessionEnded: true,
    };
  }
  if (details.profile !== "arch") {
    return { error: "Use the selected interactive terminal." };
  }
  try {
    return await executeLinux(config, details.id, command);
  } catch (error) {
    return commandFailure(error);
  }
}

export async function updateLinuxShell(session: string, input: ShellInput) {
  const { identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (!config) {
    return { error: "Linux runtime is not configured." };
  }
  if (typeof session !== "string" || !isShellInput(input)) {
    return { error: "Invalid terminal input." };
  }
  const details = verifyLinuxSessionDetails(session, identity.id, config.secret);
  if (!details) {
    return { error: "Session expired. Start a new session.", sessionEnded: true };
  }
  if (["script", "debug"].includes(input.kind) && details.profile !== "powershell") {
    return { error: "Script mode is available in PowerShell." };
  }
  if (details.profile === "arch") {
    return { error: "Arch Linux uses command mode." };
  }
  const id = details.id;
  try {
    return await interactLinuxShell(config, id, input);
  } catch (error) {
    const result = commandFailure(error);
    if (result.sessionEnded) {
      await stopLinux(config, id).catch(() => undefined);
    }
    return result;
  }
}

export async function validatePowerShellScript(session: string, source: string) {
  const { identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (!config || typeof session !== "string" || !isPowerShellSource(source)) {
    return { error: "Invalid script or session." };
  }
  const details = verifyLinuxSessionDetails(session, identity.id, config.secret);
  if (details?.profile !== "powershell") {
    return { error: "Start a PowerShell session to check syntax." };
  }
  try {
    return { diagnostics: await checkPowerShellSource(config, details.id, source) };
  } catch (error) {
    return commandFailure(error);
  }
}

export async function suggestPowerShell(session: string, source: string, cursor: number) {
  const { identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (!config || typeof session !== "string" || !validCompletion(source, cursor)) {
    return { error: "Invalid completion request." };
  }
  const details = verifyLinuxSessionDetails(session, identity.id, config.secret);
  if (details?.profile !== "powershell") {
    return { error: "Start a PowerShell session for IntelliSense." };
  }
  try {
    return {
      completion: await completePowerShellSource(config, details.id, { source, cursor }),
    };
  } catch (error) {
    return commandFailure(error);
  }
}

export async function executePowerShellProject(
  session: string,
  scripts: ProjectScript[],
  selection: { entry: string; run: boolean },
) {
  const entry = selection?.entry;
  const run = selection?.run;
  const { identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (
    !config ||
    typeof session !== "string" ||
    !validProjectRun(scripts, entry) ||
    typeof run !== "boolean"
  ) {
    return {
      error:
        "Invalid project or session. Project execution is limited to 64,000 characters.",
    };
  }
  const details = verifyLinuxSessionDetails(session, identity.id, config.secret);
  if (details?.profile !== "powershell") {
    return { error: "Start a PowerShell session first." };
  }
  try {
    return await runPowerShellProject(config, details.id, { scripts, entry, run });
  } catch (error) {
    return commandFailure(error);
  }
}

async function powerShellContext(session: string) {
  const { token, identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  const details =
    config && typeof session === "string"
      ? verifyLinuxSessionDetails(session, identity.id, config.secret)
      : null;
  if (!config || details?.profile !== "powershell") {
    return null;
  }
  return { token, identity, config, id: details.id };
}

export async function backupPowerShellGit(session: string) {
  const ctx = await powerShellContext(session);
  if (!ctx) {
    return { error: "Start a PowerShell session first." };
  }
  try {
    const bundle = await exportGitBundle(ctx.config, ctx.id);
    const response = await requestStudentBackend(
      ctx.token,
      "/rest/v1/risa_powershell_git_backups?on_conflict=owner_id",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({
          owner_id: ctx.identity.id,
          bundle,
          updated_at: new Date().toISOString(),
        }),
      },
    );
    return response?.ok ? { saved: true } : { error: "Git cloud backup failed." };
  } catch (error) {
    return commandFailure(error);
  }
}

export async function restorePowerShellGit(session: string) {
  const ctx = await powerShellContext(session);
  if (!ctx) {
    return { error: "Start a PowerShell session first." };
  }
  try {
    const response = await requestStudentBackend(
      ctx.token,
      "/rest/v1/risa_powershell_git_backups?select=bundle&owner_id=eq." +
        encodeURIComponent(ctx.identity.id),
    );
    if (!response?.ok) {
      return { error: "Git cloud backup could not be read." };
    }
    const rows = await response.json();
    const bundle: unknown = rows[0]?.bundle;
    if (!validGitBundle(bundle)) {
      return { error: "No valid Git backup exists." };
    }
    return await restoreGitBundle(ctx.config, ctx.id, bundle);
  } catch (error) {
    return commandFailure(error);
  }
}

export async function testPowerShellProject(
  session: string,
  scripts: ProjectScript[],
  entry: string,
) {
  const ctx = await powerShellContext(session);
  if (
    !ctx ||
    !validProjectRun(scripts, entry) ||
    !entry.toLowerCase().endsWith(".tests.ps1")
  ) {
    return { error: "Choose a saved .Tests.ps1 script in an active PowerShell session." };
  }
  try {
    return await runPowerShellTests(ctx.config, ctx.id, { scripts, entry });
  } catch (error) {
    return commandFailure(error);
  }
}

export async function endLinuxSession(session: string) {
  const { identity, token } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (!config || typeof session !== "string") {
    return { error: "Invalid session." };
  }
  const details = verifyLinuxSessionDetails(session, identity.id, config.secret);
  if (!details) {
    return { error: "Session expired or invalid." };
  }
  try {
    await stopLinux(config, details.id);
    if (details.lease) {
      await releaseLabSlot(token, details.lease);
    }
    return { stopped: true };
  } catch {
    return { error: "Could not confirm shutdown. The sandbox expires automatically." };
  }
}

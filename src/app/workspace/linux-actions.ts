"use server";

import { headers } from "next/headers";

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
import { requireAdminSession } from "@/lib/risa-staff-session";
import {
  executeLinux,
  LinuxRuntimeError,
  sandboxConfig,
  sessionDuration,
  signLinuxSession,
  startLinux,
  stopLinux,
  verifyLinuxSession,
  verifyLinuxSessionDetails,
} from "@/lib/risa-linux-sandbox";

async function runtimeSandboxConfig() {
  const requestHeaders = await headers();
  return sandboxConfig(requestHeaders.get("x-vercel-oidc-token"));
}

export async function startLinuxSession(profile: LinuxProfile = "ubuntu") {
  const { identity } = await requireAdminSession();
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
  try {
    const expires = Date.now() + sessionDuration;
    const id = await startLinux(config, profile);
    let output: string;
    try {
      output = linuxProfiles[profile].interactive
        ? await initializeLinuxShell(config, id, profile)
        : "Arch Linux ready. Enter a non-interactive Bash command.";
    } catch (error) {
      await stopLinux(config, id).catch(() => undefined);
      throw error;
    }
    return {
      session: signLinuxSession(
        { id, user: identity.id, expires, profile },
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

export async function endLinuxSession(session: string) {
  const { identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (!config || typeof session !== "string") {
    return { error: "Invalid session." };
  }
  const id = verifyLinuxSession(session, identity.id, config.secret);
  if (!id) {
    return { error: "Session expired or invalid." };
  }
  try {
    await stopLinux(config, id);
    return { stopped: true };
  } catch {
    return { error: "Could not confirm shutdown. The sandbox expires automatically." };
  }
}

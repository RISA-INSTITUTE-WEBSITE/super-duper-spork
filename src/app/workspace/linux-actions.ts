"use server";

import { headers } from "next/headers";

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
} from "@/lib/risa-linux-sandbox";

async function runtimeSandboxConfig() {
  const requestHeaders = await headers();
  return sandboxConfig(requestHeaders.get("x-vercel-oidc-token"));
}

export async function startLinuxSession() {
  const { identity } = await requireAdminSession();
  const config = await runtimeSandboxConfig();
  if (!config) {
    return {
      error:
        "Linux runtime credentials are unavailable. Check the project OIDC and signing secret.",
    };
  }
  try {
    const expires = Date.now() + sessionDuration;
    const id = await startLinux(config);
    return {
      session: signLinuxSession(
        { id, user: identity.id, expires },
        config.secret,
      ),
      expires,
    };
  } catch {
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
  const id = verifyLinuxSession(session, identity.id, config.secret);
  if (!id) {
    return {
      error: "Session expired or invalid. Start a new Linux session.",
      sessionEnded: true,
    };
  }
  try {
    return await executeLinux(config, id, command);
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

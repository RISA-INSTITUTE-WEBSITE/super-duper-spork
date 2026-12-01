"use server";

import { headers } from "next/headers";

import { validNativeInput, type NativeInput } from "@/lib/risa-native-terminal";
import { nativeScreen } from "@/lib/risa-native-terminal-runtime";
import { requireAdminSession } from "@/lib/risa-staff-session";
import {
  LinuxRuntimeError,
  sandboxConfig,
  verifyLinuxSessionDetails,
} from "@/lib/risa-linux-sandbox";

export async function updateNativeScreen(session: string, input: NativeInput) {
  const { identity } = await requireAdminSession();
  const config = sandboxConfig((await headers()).get("x-vercel-oidc-token"));
  if (!config || typeof session !== "string" || !validNativeInput(input)) {
    return { error: "Invalid terminal request." };
  }
  const details = verifyLinuxSessionDetails(session, identity.id, config.secret);
  if (!details || details.profile === "arch") {
    return { error: "An active interactive session is required.", ended: !details };
  }
  try {
    return { frame: await nativeScreen(config, details.id, input) };
  } catch (error) {
    return {
      error:
        error instanceof LinuxRuntimeError
          ? error.message
          : "Native screen request failed.",
      ended: error instanceof LinuxRuntimeError && error.sessionEnded,
    };
  }
}

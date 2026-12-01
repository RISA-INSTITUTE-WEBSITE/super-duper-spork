"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";

import { releaseLabSlot } from "@/lib/risa-lab-capacity";
import { requestStudentBackend } from "@/lib/student-auth-api";
import {
  LinuxRuntimeError,
  sandboxConfig,
  signLinuxSession,
  startSandboxSnapshot,
  stopLinux,
  verifyLinuxSessionDetails,
} from "@/lib/risa-linux-sandbox";
import {
  executeNativeSql,
  initializeNativeSql,
  isNativeSqlEngine,
  nativeSqlOwner,
  validNativeQuery,
  type NativeSqlEngine,
} from "@/lib/risa-native-sql";
import { requireAdminSession } from "@/lib/risa-staff-session";

const nativeDuration = 900_000;

async function reserveSqlSlot(token: string, lease: string) {
  const result = await requestStudentBackend(
    token,
    "/rest/v1/rpc/risa_reserve_sql_slot",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_lease: lease }),
    },
  );
  return Boolean(result?.ok && (await result.json()) === true);
}

async function nativeContext() {
  const { token, identity } = await requireAdminSession();
  const config = sandboxConfig((await headers()).get("x-vercel-oidc-token"));
  return { token, identity, config };
}

function errorMessage(error: unknown) {
  return error instanceof LinuxRuntimeError
    ? { error: error.message, ended: error.sessionEnded }
    : { error: "Database sandbox operation failed.", ended: false };
}

export async function startNativeSql(engine: NativeSqlEngine) {
  const { token, identity, config } = await nativeContext();
  const snapshot = process.env.RISA_NATIVE_SQL_SNAPSHOT_ID;
  if (!config || !snapshot || !isNativeSqlEngine(engine)) {
    return { error: "Native SQL runtime is not configured." };
  }
  const lease = randomUUID();
  if (!(await reserveSqlSlot(token, lease))) {
    return { error: "Lab capacity unavailable. End the existing sandbox first." };
  }
  try {
    const expires = Date.now() + nativeDuration;
    const id = await startSandboxSnapshot(config, snapshot, nativeDuration);
    try {
      const output = await initializeNativeSql(config, id, engine);
      return {
        session: signLinuxSession(
          { id, user: nativeSqlOwner(identity.id, engine), expires, lease },
          config.secret,
        ),
        expires,
        output,
      };
    } catch (error) {
      await stopLinux(config, id)
        .then(() => releaseLabSlot(token, lease))
        .catch(() => undefined);
      throw error;
    }
  } catch (error) {
    return errorMessage(error);
  }
}

async function sessionContext(engine: NativeSqlEngine, session: string) {
  const ctx = await nativeContext();
  const config = ctx.config;
  if (!config || !isNativeSqlEngine(engine) || typeof session !== "string") {
    return null;
  }
  const details = verifyLinuxSessionDetails(
    session,
    nativeSqlOwner(ctx.identity.id, engine),
    config.secret,
  );
  return details ? { ...ctx, config, details } : null;
}

export async function runNativeSql(
  engine: NativeSqlEngine,
  session: string,
  query: string,
) {
  const ctx = await sessionContext(engine, session);
  if (!ctx || !validNativeQuery(query)) {
    return { error: "Invalid SQL or expired database session." };
  }
  try {
    return await executeNativeSql(ctx.config, ctx.details.id, { engine, query });
  } catch (error) {
    return errorMessage(error);
  }
}

export async function endNativeSql(engine: NativeSqlEngine, session: string) {
  const ctx = await sessionContext(engine, session);
  if (!ctx) {
    return { error: "Invalid or expired database session." };
  }
  try {
    await stopLinux(ctx.config, ctx.details.id);
    if (ctx.details.lease) {
      await releaseLabSlot(ctx.token, ctx.details.lease);
    }
    return { stopped: true };
  } catch (error) {
    return errorMessage(error);
  }
}

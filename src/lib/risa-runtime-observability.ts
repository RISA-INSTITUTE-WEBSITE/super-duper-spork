type RuntimeFailure = "transport" | "provider" | "command_stream";

/** Deliberately excludes tokens, user IDs, commands, paths and provider bodies. */
export function reportRuntimeFailure(
  kind: RuntimeFailure,
  durationMs: number,
  status?: number,
) {
  console.warn(
    JSON.stringify({
      event: "risa.runtime.failure",
      kind,
      duration_ms: Math.max(0, Math.round(durationMs)),
      ...(status === undefined ? {} : { status }),
    }),
  );
}

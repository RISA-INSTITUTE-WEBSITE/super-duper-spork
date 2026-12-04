import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";

import { brokerStartup } from "./risa-native-sql-broker";

export type NativeSqlEngine = "postgresql" | "mysql";
type Config = NonNullable<ReturnType<typeof sandboxConfig>>;

export function isNativeSqlEngine(value: unknown): value is NativeSqlEngine {
  return value === "postgresql" || value === "mysql";
}

export function nativeSqlOwner(user: string, engine: NativeSqlEngine) {
  return user + ":sql:" + engine;
}

export function validNativeQuery(query: unknown): query is string {
  return (
    typeof query === "string" &&
    query.length <= 4000 &&
    query.trim().length > 0 &&
    !query.includes("\0") &&
    !query.trimStart().startsWith("\\")
  );
}

export function nativeSqlArguments(engine: NativeSqlEngine, query: string): string[] {
  if (!isNativeSqlEngine(engine) || !validNativeQuery(query)) {
    throw new LinuxRuntimeError("Enter SQL only (no client meta-commands).");
  }
  return [
    'exec /usr/bin/python3 "$HOME/.local/risa-sql/broker.py" studio "$1"',
    "risa-native-sql",
    query,
  ];
}

export async function initializeNativeSql(
  config: Config,
  id: string,
  engine: NativeSqlEngine,
) {
  const command =
    engine === "postgresql"
      ? '"$HOME/.local/risa-sql/start-postgres.sh"'
      : '"$HOME/.local/risa-sql/start-mysql.sh"';
  const result = await runSandboxBash(config, id, [command]);
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError(
      "Database startup failed. Check the prepared runtime snapshot.",
    );
  }
  const broker = await runSandboxBash(config, id, brokerStartup(engine));
  if (broker.exitCode !== 0) {
    throw new LinuxRuntimeError("Persistent SQL connection could not be started.");
  }
  return result.output;
}

export async function executeNativeSql(
  config: Config,
  id: string,
  request: { engine: NativeSqlEngine; query: string },
) {
  return runSandboxBash(config, id, nativeSqlArguments(request.engine, request.query));
}

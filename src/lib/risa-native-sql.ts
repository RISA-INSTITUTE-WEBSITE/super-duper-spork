import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";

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
  if (!validNativeQuery(query)) {
    throw new LinuxRuntimeError("Enter SQL only (no client meta-commands).");
  }
  const command =
    engine === "postgresql"
      ? 'PGOPTIONS="-c statement_timeout=5000 -c lock_timeout=3000" psql -X -v ON_ERROR_STOP=1 -P pager=off -h "$HOME/.local/risa-sql/pg" -U risa -d practice -c "$1"'
      : 'printf "%s\\n" "$1" | mysql --no-defaults --binary-mode --local-infile=0 --batch --raw --protocol=SOCKET --socket="$HOME/.local/risa-sql/mysql/mysql.sock" -u risa practice';
  return [command, "risa-native-sql", query];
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
  return result.output;
}

export async function executeNativeSql(
  config: Config,
  id: string,
  request: { engine: NativeSqlEngine; query: string },
) {
  return runSandboxBash(config, id, nativeSqlArguments(request.engine, request.query));
}

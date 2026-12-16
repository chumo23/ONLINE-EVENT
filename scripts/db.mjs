// Starts a local PostgreSQL in the foreground (Windows without Docker; see CLAUDE.md).
// Binaries: PG_BIN or %USERPROFILE%/.local/pgsql/bin; data: PG_DATA or %USERPROFILE%/.local/pgsql-data.
// Listens on 127.0.0.1:5432 only. With Docker, use `docker compose up -d postgres` instead.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const bin = process.env.PG_BIN ?? join(homedir(), ".local", "pgsql", "bin");
const data = process.env.PG_DATA ?? join(homedir(), ".local", "pgsql-data");
const exe = join(bin, process.platform === "win32" ? "postgres.exe" : "postgres");
if (!existsSync(exe)) {
  console.error(`PostgreSQL not found at ${exe}. Set PG_BIN, or run "docker compose up -d postgres".`);
  process.exit(1);
}
if (!existsSync(join(data, "PG_VERSION"))) {
  console.error(`No database cluster at ${data}. Create one with:\n  "${join(bin, "initdb")}" -D "${data}" -U ves -W -E UTF8 --locale=C --auth=scram-sha-256`);
  process.exit(1);
}
const pg = spawn(exe, ["-D", data, "-h", "127.0.0.1", "-p", process.env.PG_PORT ?? "5432"], { stdio: "inherit" });
const stop = () => pg.kill("SIGINT");
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
pg.on("exit", (code) => process.exit(code ?? 0));

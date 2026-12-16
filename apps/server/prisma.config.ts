import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Secrets live in the repo-root .env (CLAUDE.md rule 7).
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// `prisma generate` (run on install) needs no database, so a fresh clone without .env still
// installs. migrate / deploy do need DATABASE_URL and fail with a clear error without it.
const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  ...(url ? { datasource: { url } } : {}),
});

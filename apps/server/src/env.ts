/**
 * Loads the repo-root .env (if present) before anything reads process.env.
 * Import this first in the entry point. Real environment variables win over .env.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

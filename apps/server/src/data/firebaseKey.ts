import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ServiceAccount } from "./firestoreRest";

const serverDir = resolve(fileURLToPath(new URL(".", import.meta.url)), "../..");

/**
 * The Firebase service account key, from (first match wins):
 * - FIREBASE_SERVICE_ACCOUNT_JSON: the whole key JSON, or the same base64-encoded (for hosts
 *   like Railway / Render where there is no file to point at);
 * - FIREBASE_SERVICE_ACCOUNT: path of the key file, relative to apps/server or absolute.
 * Returns null when neither is set (the emulator needs no key).
 */
export function loadServiceAccount(): ServiceAccount | null {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  let account: Partial<ServiceAccount> | null = null;
  let where = "";
  if (inline) {
    where = "FIREBASE_SERVICE_ACCOUNT_JSON";
    const text = inline.startsWith("{") ? inline : Buffer.from(inline, "base64").toString("utf8");
    try {
      account = JSON.parse(text);
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON (paste the whole key file, or its base64)");
    }
  } else if (keyPath) {
    where = keyPath;
    const file = isAbsolute(keyPath) ? keyPath : resolve(serverDir, keyPath);
    try {
      account = JSON.parse(readFileSync(file, "utf8"));
    } catch (err) {
      throw new Error(`Can't read the Firebase key FIREBASE_SERVICE_ACCOUNT=${keyPath} (${(err as Error).message})`);
    }
  } else return null;
  if (!account?.project_id || !account.client_email || !account.private_key) {
    throw new Error(`${where} is not a Firebase service account key (project_id / client_email / private_key missing)`);
  }
  // Some hosts turn the key's line breaks into literal "\n".
  return { project_id: account.project_id, client_email: account.client_email, private_key: account.private_key.replace(/\\n/g, "\n") };
}

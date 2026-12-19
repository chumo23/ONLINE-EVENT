import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DataStore } from "./types";

export * from "./types";

/**
 * DATA_BACKEND=firebase  → Cloud Firestore (FIREBASE_SERVICE_ACCOUNT = path of the key JSON,
 *                          or FIRESTORE_EMULATOR_HOST + FIREBASE_PROJECT_ID for the emulator)
 * anything else          → PostgreSQL through Prisma (DATABASE_URL)
 * Only the chosen backend is loaded, so Firebase needs no DATABASE_URL and vice versa.
 */
export const backendName = process.env.DATA_BACKEND?.trim().toLowerCase() === "firebase" ? "firebase" : "postgres";

const serverDir = resolve(fileURLToPath(new URL(".", import.meta.url)), "../..");

async function open(): Promise<DataStore> {
  if (backendName === "postgres") return (await import("./postgres")).postgresStore;
  const { Firestore } = await import("./firestoreRest");
  const { firebaseStore } = await import("./firebase");
  const emulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  let account = null;
  if (keyPath) {
    const file = isAbsolute(keyPath) ? keyPath : resolve(serverDir, keyPath);
    try {
      account = JSON.parse(readFileSync(file, "utf8"));
    } catch (err) {
      throw new Error(`Can't read the Firebase key FIREBASE_SERVICE_ACCOUNT=${keyPath} (${(err as Error).message})`);
    }
    if (!account?.project_id || !account?.client_email || !account?.private_key) throw new Error(`${keyPath} is not a Firebase service account key (project_id / client_email / private_key missing)`);
  } else if (!emulator) {
    throw new Error("DATA_BACKEND=firebase needs FIREBASE_SERVICE_ACCOUNT (path of the key JSON) in .env");
  }
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || account?.project_id || "demo-snow-town";
  return firebaseStore(new Firestore(projectId, account, emulator || undefined));
}

/** The data store of this process. */
export const data: DataStore = await open();

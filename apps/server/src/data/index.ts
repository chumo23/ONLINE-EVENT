import type { DataStore } from "./types";

export * from "./types";

/**
 * DATA_BACKEND=firebase  → Cloud Firestore (FIREBASE_SERVICE_ACCOUNT = path of the key JSON, or
 *                          FIREBASE_SERVICE_ACCOUNT_JSON = the key itself on hosts without files,
 *                          or FIRESTORE_EMULATOR_HOST + FIREBASE_PROJECT_ID for the emulator)
 * anything else          → PostgreSQL through Prisma (DATABASE_URL)
 * Only the chosen backend is loaded, so Firebase needs no DATABASE_URL and vice versa.
 */
export const backendName = process.env.DATA_BACKEND?.trim().toLowerCase() === "firebase" ? "firebase" : "postgres";

async function open(): Promise<DataStore> {
  if (backendName === "postgres") return (await import("./postgres")).postgresStore;
  const { Firestore } = await import("./firestoreRest");
  const { firebaseStore } = await import("./firebase");
  const { loadServiceAccount } = await import("./firebaseKey");
  const emulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const account = loadServiceAccount();
  if (!account && !emulator) {
    throw new Error("DATA_BACKEND=firebase needs FIREBASE_SERVICE_ACCOUNT (path of the key JSON) or FIREBASE_SERVICE_ACCOUNT_JSON (the key itself)");
  }
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || account?.project_id || "demo-snow-town";
  return firebaseStore(new Firestore(projectId, account, emulator || undefined));
}

/** The data store of this process. */
export const data: DataStore = await open();

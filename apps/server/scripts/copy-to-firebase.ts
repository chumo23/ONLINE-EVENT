/**
 * One-time copy of everything in PostgreSQL into Firebase (Firestore), keeping user ids and map
 * version numbers, so logged-in players stay logged in after switching DATA_BACKEND=firebase.
 * Needs both DATABASE_URL and FIREBASE_SERVICE_ACCOUNT in .env. Running it again overwrites the
 * copied documents with the PostgreSQL data (anything added only in Firebase is kept).
 *   pnpm --filter @ves/server data:copy-to-firebase
 * Uploaded files themselves stay where they are (local folder or S3); only their records move.
 */
import "../src/env";
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { db } from "../src/db";
import { objectCount, pack, releaseId } from "../src/data/firebase";
import { Firestore, type Write } from "../src/data/firestoreRest";

const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
const emulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();
if (!keyPath && !emulator) throw new Error("Set FIREBASE_SERVICE_ACCOUNT (path of the key JSON) in .env first");
const account = keyPath ? JSON.parse(readFileSync(isAbsolute(keyPath) ? keyPath : resolve(import.meta.dirname, "..", keyPath), "utf8")) : null;
const fs = new Firestore(process.env.FIREBASE_PROJECT_ID?.trim() || account?.project_id || "demo-snow-town", account, emulator || undefined);

/** Firestore takes at most 500 writes per commit; maps are big, so keep batches small. */
async function commitAll(writes: Write[], size = 20) {
  for (let i = 0; i < writes.length; i += size) await fs.commit(writes.slice(i, i + size));
}

const users = await db.user.findMany();
await commitAll(
  users.flatMap((u): Write[] => [
    { set: `users/${u.id}`, data: { email: u.email, passwordHash: u.passwordHash, role: u.role, tokenVersion: u.tokenVersion, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt } },
    { set: `userEmails/${u.email}`, data: { userId: u.id } },
  ]),
  200,
);
console.log(`users:    ${users.length}`);

const releases = await db.mapRelease.findMany({ orderBy: { version: "asc" } });
await commitAll(releases.map((r): Write => ({ set: `mapReleases/${releaseId(r.version)}`, data: { version: r.version, objects: objectCount(r.doc), gz: pack(r.doc), createdAt: r.createdAt } })), 5);
const top = releases.at(-1)?.version ?? 0;
const counter = Number((await fs.get("counters/mapRelease"))?.next ?? 0);
if (top > counter) await fs.commit([{ set: "counters/mapRelease", data: { next: top } }]);
console.log(`maps:     ${releases.length} versions (newest v${top})`);

const draft = await db.mapDraft.findUnique({ where: { id: "main" } });
if (draft) await fs.commit([{ set: "mapDraft/main", data: { objects: objectCount(draft.doc), gz: pack(draft.doc), updatedAt: draft.updatedAt } }]);
console.log(`draft:    ${draft ? "yes" : "none"}`);

const settings = await db.setting.findMany();
await commitAll(settings.map((s): Write => ({ set: `settings/${s.key}`, data: { value: s.value, updatedAt: s.updatedAt } })));
console.log(`settings: ${settings.map((s) => s.key).join(", ") || "none"}`);

const uploads = await db.upload.findMany();
await commitAll(uploads.map((u): Write => ({ set: `uploads/${u.id}`, data: { originalName: u.originalName, mime: u.mime, size: u.size, url: u.url, createdAt: u.createdAt } })), 200);
console.log(`uploads:  ${uploads.length} records`);

console.log("Done. Now set DATA_BACKEND=firebase in .env and restart.");
await db.$disconnect();

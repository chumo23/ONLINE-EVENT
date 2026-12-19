import { randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Role } from "@ves/shared";
import { FirestoreError, type Fields, type Firestore } from "./firestoreRest";
import { EmailTakenError, type CodeRecord, type DataStore, type ReleaseRecord, type UploadRecord, type UserRecord } from "./types";

/**
 * Firebase (Cloud Firestore) collections:
 *   users/{id}               email, passwordHash, role, tokenVersion, createdAt, lastLoginAt
 *   userEmails/{email}       userId              (keeps emails unique)
 *   emailCodes/{purpose:email}  codeHash, expiresAt, attempts, sentAt
 *   mapReleases/{00000001}   version, objects, gz (gzipped map JSON), createdAt
 *   mapDraft/main            objects, gz, updatedAt
 *   counters/mapRelease      next                (last version number used)
 *   settings/{key}           value, updatedAt
 *   uploads/{key}            originalName, mime, size, url, createdAt
 * Maps are gzipped bytes: a big map as nested fields would pass Firestore's per-document index
 * limits, and the gzip stays far below the 1 MiB document limit.
 */

const conflict = (err: unknown) => err instanceof FirestoreError && (err.status === "ALREADY_EXISTS" || err.status === "FAILED_PRECONDITION");

const asUser = (id: string, f: Fields): UserRecord => ({
  id,
  email: String(f.email),
  passwordHash: String(f.passwordHash),
  role: (f.role as Role) ?? "user",
  tokenVersion: Number(f.tokenVersion ?? 0),
  createdAt: f.createdAt as Date,
  lastLoginAt: (f.lastLoginAt as Date | null) ?? null,
});

export const pack = (doc: unknown) => gzipSync(Buffer.from(JSON.stringify(doc)));
const unpack = (gz: unknown): unknown => JSON.parse(gunzipSync(gz as Buffer).toString("utf8"));
export const objectCount = (doc: unknown) => ((doc as { objects?: unknown[] })?.objects ?? []).length;
export const releaseId = (v: number) => String(v).padStart(8, "0");
const codeId = (email: string, purpose: string) => `${purpose}:${email}`;

export function firebaseStore(fs: Firestore): DataStore {
  const users: DataStore["users"] = {
    async byId(id) {
      if (!id || id.includes("/")) return null;
      const f = await fs.get(`users/${id}`);
      return f && asUser(id, f);
    },
    async byEmail(email) {
      if (!email || email.includes("/")) return null;
      const idx = await fs.get(`userEmails/${email}`);
      return idx ? users.byId(String(idx.userId)) : null;
    },
    async create(u) {
      const id = randomBytes(12).toString("base64url");
      const data = { email: u.email, passwordHash: u.passwordHash, role: u.role, tokenVersion: 0, createdAt: new Date(), lastLoginAt: u.lastLoginAt };
      try {
        await fs.commit([
          { set: `userEmails/${u.email}`, data: { userId: id }, mustNotExist: true },
          { set: `users/${id}`, data, mustNotExist: true },
        ]);
      } catch (err) {
        if (conflict(err)) throw new EmailTakenError();
        throw err;
      }
      return asUser(id, data);
    },
    async update(id, c) {
      const data: Fields = { passwordHash: c.passwordHash, role: c.role, lastLoginAt: c.lastLoginAt };
      await fs.commit([{ update: `users/${id}`, data, mustExist: true, increment: c.bumpTokenVersion ? { tokenVersion: 1 } : undefined }]);
      const u = await users.byId(id);
      if (!u) throw new Error(`user ${id} disappeared`);
      return u;
    },
    list: async (limit) => (await fs.list("users", "createdAt", "ASCENDING", limit)).map((d) => asUser(d.id, d.fields)),
  };

  return {
    name: "firebase",
    async check() {
      await fs.get("counters/mapRelease");
    },
    users,
    codes: {
      async get(email, purpose) {
        const f = await fs.get(`emailCodes/${codeId(email, purpose)}`);
        if (!f) return null;
        return { email, purpose, codeHash: String(f.codeHash), expiresAt: f.expiresAt as Date, attempts: Number(f.attempts ?? 0), sentAt: f.sentAt as Date } satisfies CodeRecord;
      },
      async put(email, purpose, codeHash, expiresAt) {
        await fs.commit([{ set: `emailCodes/${codeId(email, purpose)}`, data: { email, purpose, codeHash, expiresAt, attempts: 0, sentAt: new Date() } }]);
      },
      async addAttempt(email, purpose) {
        await fs.commit([{ update: `emailCodes/${codeId(email, purpose)}`, data: {}, mustExist: true, increment: { attempts: 1 } }]);
      },
      async remove(email, purpose) {
        await fs.commit([{ delete: `emailCodes/${codeId(email, purpose)}` }]);
      },
    },
    maps: {
      async latest() {
        const [d] = await fs.list("mapReleases", "version", "DESCENDING", 1);
        return d ? ({ version: Number(d.fields.version), doc: unpack(d.fields.gz), createdAt: d.fields.createdAt as Date } satisfies ReleaseRecord) : null;
      },
      async release(doc) {
        const [[next]] = (await fs.commit([{ update: "counters/mapRelease", data: {}, increment: { next: 1 } }])) as [[number]];
        const rec = { version: next, doc, createdAt: new Date() };
        await fs.commit([{ set: `mapReleases/${releaseId(next)}`, data: { version: next, objects: objectCount(doc), gz: pack(doc), createdAt: rec.createdAt }, mustNotExist: true }]);
        return rec;
      },
      async draft() {
        const f = await fs.get("mapDraft/main");
        return f?.gz ? unpack(f.gz) : null;
      },
      async saveDraft(doc) {
        await fs.commit([{ set: "mapDraft/main", data: { objects: objectCount(doc), gz: pack(doc), updatedAt: new Date() } }]);
      },
    },
    settings: {
      async get(keys) {
        const out = new Map<string, unknown>();
        for (const k of keys) {
          const f = await fs.get(`settings/${k}`);
          if (f && "value" in f) out.set(k, f.value);
        }
        return out;
      },
      async set(key, value) {
        await fs.commit([{ set: `settings/${key}`, data: { value, updatedAt: new Date() } }]);
      },
    },
    uploads: {
      async add(u) {
        await fs.commit([{ set: `uploads/${u.id}`, data: { ...u, createdAt: new Date() } }]);
      },
      list: async (limit) =>
        (await fs.list("uploads", "createdAt", "DESCENDING", limit)).map(
          (d): UploadRecord => ({
            id: d.id,
            originalName: String(d.fields.originalName),
            mime: String(d.fields.mime),
            size: Number(d.fields.size),
            url: String(d.fields.url),
            createdAt: d.fields.createdAt as Date,
          }),
        ),
    },
  };
}

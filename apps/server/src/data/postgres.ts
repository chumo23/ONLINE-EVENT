import type { Role } from "@ves/shared";
import { db } from "../db";
import type { User } from "../generated/prisma/client";
import { EmailTakenError, type DataStore, type UserRecord } from "./types";

const user = (u: User): UserRecord => ({ ...u, role: u.role as Role });
const key = (email: string, purpose: string) => ({ email_purpose: { email, purpose } });

/** PostgreSQL through Prisma (tables in prisma/schema.prisma). */
export const postgresStore: DataStore = {
  name: "postgres",
  async check() {
    await db.setting.findFirst();
  },
  users: {
    byId: async (id) => {
      const u = await db.user.findUnique({ where: { id } });
      return u && user(u);
    },
    byEmail: async (email) => {
      const u = await db.user.findUnique({ where: { email } });
      return u && user(u);
    },
    async create(data) {
      try {
        return user(await db.user.create({ data }));
      } catch (err) {
        if ((err as { code?: string }).code === "P2002") throw new EmailTakenError();
        throw err;
      }
    },
    update: async (id, c) =>
      user(
        await db.user.update({
          where: { id },
          data: {
            passwordHash: c.passwordHash,
            role: c.role,
            lastLoginAt: c.lastLoginAt,
            tokenVersion: c.bumpTokenVersion ? { increment: 1 } : undefined,
          },
        }),
      ),
    list: async (limit) => (await db.user.findMany({ orderBy: { createdAt: "asc" }, take: limit })).map(user),
  },
  codes: {
    get: (email, purpose) => db.emailCode.findUnique({ where: key(email, purpose) }),
    async put(email, purpose, codeHash, expiresAt) {
      await db.emailCode.upsert({
        where: key(email, purpose),
        create: { email, purpose, codeHash, expiresAt },
        update: { codeHash, expiresAt, attempts: 0, sentAt: new Date() },
      });
    },
    async addAttempt(email, purpose) {
      await db.emailCode.update({ where: key(email, purpose), data: { attempts: { increment: 1 } } });
    },
    async remove(email, purpose) {
      await db.emailCode.deleteMany({ where: { email, purpose } });
    },
  },
  maps: {
    latest: () => db.mapRelease.findFirst({ orderBy: { version: "desc" } }),
    release: (doc) => db.mapRelease.create({ data: { doc: doc as object } }),
    draft: async () => (await db.mapDraft.findUnique({ where: { id: "main" } }))?.doc ?? null,
    async saveDraft(doc) {
      const json = doc as object;
      await db.mapDraft.upsert({ where: { id: "main" }, create: { id: "main", doc: json }, update: { doc: json } });
    },
  },
  settings: {
    get: async (keys) => new Map((await db.setting.findMany({ where: { key: { in: keys } } })).map((r) => [r.key, r.value as unknown])),
    async set(k, value) {
      const json = value as object;
      await db.setting.upsert({ where: { key: k }, create: { key: k, value: json }, update: { value: json } });
    },
  },
  uploads: {
    async add(u) {
      await db.upload.create({ data: u });
    },
    list: (limit) => db.upload.findMany({ orderBy: { createdAt: "desc" }, take: limit }),
  },
};

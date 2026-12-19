import type { Role } from "@ves/shared";

/**
 * Everything the server keeps between restarts, behind one interface so the backend can be
 * PostgreSQL (Prisma) or Firebase (Firestore). Pick it with DATA_BACKEND in .env.
 */

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  /** As stored; `roleOf()` in accounts.ts applies ADMIN_EMAILS on top. */
  role: Role;
  /** Bumped on password reset: older login tokens stop working. */
  tokenVersion: number;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export interface CodeRecord {
  email: string;
  purpose: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  sentAt: Date;
}

export interface ReleaseRecord {
  version: number;
  doc: unknown;
  createdAt: Date;
}

export interface UploadRecord {
  id: string;
  originalName: string;
  mime: string;
  size: number;
  url: string;
  createdAt: Date;
}

/** Thrown by `users.create` when the email already has an account. */
export class EmailTakenError extends Error {
  constructor() {
    super("email already has an account");
  }
}

export interface DataStore {
  /** "postgres" or "firebase" (shown in the startup log). */
  readonly name: string;
  /** A cheap read that fails fast when the backend can't be reached. */
  check(): Promise<void>;
  users: {
    byId(id: string): Promise<UserRecord | null>;
    byEmail(email: string): Promise<UserRecord | null>;
    create(u: { email: string; passwordHash: string; role: Role; lastLoginAt: Date | null }): Promise<UserRecord>;
    update(id: string, changes: { passwordHash?: string; role?: Role; lastLoginAt?: Date; bumpTokenVersion?: boolean }): Promise<UserRecord>;
    /** Oldest first. */
    list(limit: number): Promise<UserRecord[]>;
  };
  codes: {
    get(email: string, purpose: string): Promise<CodeRecord | null>;
    /** Stores a fresh code (attempts back to 0, sentAt = now). */
    put(email: string, purpose: string, codeHash: string, expiresAt: Date): Promise<void>;
    addAttempt(email: string, purpose: string): Promise<void>;
    remove(email: string, purpose: string): Promise<void>;
  };
  maps: {
    latest(): Promise<ReleaseRecord | null>;
    /** Stores a new release with the next version number. */
    release(doc: unknown): Promise<ReleaseRecord>;
    draft(): Promise<unknown | null>;
    saveDraft(doc: unknown): Promise<void>;
  };
  settings: {
    get(keys: string[]): Promise<Map<string, unknown>>;
    set(key: string, value: unknown): Promise<void>;
  };
  uploads: {
    add(u: Omit<UploadRecord, "createdAt">): Promise<void>;
    /** Newest first. */
    list(limit: number): Promise<UploadRecord[]>;
  };
}

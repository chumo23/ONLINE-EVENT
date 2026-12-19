import { createSign } from "node:crypto";

/**
 * A small Cloud Firestore client over the REST API (no SDK, like s3.ts): a service account key
 * signs a JWT, Google swaps it for an access token, and documents are read and written with
 * plain fetch. Set FIRESTORE_EMULATOR_HOST (e.g. 127.0.0.1:8080) to talk to the local emulator
 * without a key.
 */

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { bytesValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

export type Fields = Record<string, unknown>;

/** JS → Firestore value. Dates become timestamps, Buffers bytes, integers integerValue. */
export function encode(v: unknown): FsValue {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Buffer.isBuffer(v)) return { bytesValue: v.toString("base64") };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (typeof v === "object") return { mapValue: { fields: encodeFields(v as Fields) } };
  throw new Error(`can't store a ${typeof v} in Firestore`);
}

export function encodeFields(o: Fields): Record<string, FsValue> {
  const out: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = encode(v);
  return out;
}

/** Firestore value → JS (the reverse of `encode`). */
export function decode(v: FsValue): unknown {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("stringValue" in v) return v.stringValue;
  if ("bytesValue" in v) return Buffer.from(v.bytesValue, "base64");
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(decode);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields ?? {});
  return null;
}

export function decodeFields(f: Record<string, FsValue>): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(f)) out[k] = decode(v);
  return out;
}

/** An HTTP error from Firestore; `status` is the gRPC-style code, e.g. ALREADY_EXISTS. */
export class FirestoreError extends Error {
  constructor(
    readonly http: number,
    readonly status: string,
    message: string,
  ) {
    super(`Firestore ${http} ${status}: ${message}`);
  }
}

/** One write of a commit (all writes of a commit succeed or fail together). */
export type Write =
  | { set: string; data: Fields; mustNotExist?: boolean }
  | { update: string; data: Fields; mustExist?: boolean; increment?: Record<string, number> }
  | { delete: string };

const base64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export class Firestore {
  private readonly origin: string;
  private readonly root: string;
  private token: { value: string; expires: number } | null = null;

  constructor(
    readonly projectId: string,
    private readonly account: ServiceAccount | null,
    emulatorHost?: string,
  ) {
    this.origin = emulatorHost ? `http://${emulatorHost}` : "https://firestore.googleapis.com";
    this.root = `projects/${projectId}/databases/(default)/documents`;
    if (!account && !emulatorHost) throw new Error("Firestore needs a service account key (or FIRESTORE_EMULATOR_HOST)");
  }

  /** Full resource name of a document path like "users/abc". */
  name(path: string) {
    return `${this.root}/${path}`;
  }

  private async accessToken(): Promise<string | null> {
    if (!this.account) return null; // emulator
    if (this.token && this.token.expires > Date.now() + 60_000) return this.token.value;
    const now = Math.floor(Date.now() / 1000);
    const head = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64url(
      JSON.stringify({
        iss: this.account.client_email,
        scope: "https://www.googleapis.com/auth/datastore",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      }),
    );
    const sig = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(this.account.private_key);
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${head}.${claims}.${base64url(sig)}`,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
    if (!res.ok || !body.access_token) throw new Error(`Google sign-in for Firestore failed: ${body.error_description ?? body.error ?? res.status}`);
    this.token = { value: body.access_token, expires: Date.now() + (body.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }

  private async call<T>(method: string, url: string, body?: unknown): Promise<T | null> {
    const token = await this.accessToken();
    const res = await fetch(`${this.origin}/v1/${url}`, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : { authorization: "Bearer owner" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 404 && method === "GET") return null;
    const text = await res.text();
    if (!res.ok) {
      let err: { error?: { status?: string; message?: string } } = {};
      try {
        err = JSON.parse(text);
      } catch {
        /* not JSON */
      }
      throw new FirestoreError(res.status, err.error?.status ?? "UNKNOWN", err.error?.message ?? text.slice(0, 200));
    }
    return (text ? JSON.parse(text) : {}) as T;
  }

  /** A document's fields, or null if it doesn't exist. */
  async get(path: string): Promise<Fields | null> {
    const doc = await this.call<{ fields?: Record<string, FsValue> }>("GET", this.name(path));
    return doc ? decodeFields(doc.fields ?? {}) : null;
  }

  /** Applies the writes atomically; returns each write's transform results (new counter values). */
  async commit(writes: Write[]): Promise<unknown[][]> {
    const body = {
      writes: writes.map((w) => {
        if ("delete" in w) return { delete: this.name(w.delete) };
        if ("set" in w) return { update: { name: this.name(w.set), fields: encodeFields(w.data) }, ...(w.mustNotExist ? { currentDocument: { exists: false } } : {}) };
        const inc = Object.entries(w.increment ?? {});
        return {
          update: { name: this.name(w.update), fields: encodeFields(w.data) },
          updateMask: { fieldPaths: Object.keys(w.data).filter((k) => w.data[k] !== undefined) },
          ...(w.mustExist ? { currentDocument: { exists: true } } : {}),
          ...(inc.length ? { updateTransforms: inc.map(([fieldPath, n]) => ({ fieldPath, increment: encode(n) })) } : {}),
        };
      }),
    };
    const res = await this.call<{ writeResults?: { transformResults?: FsValue[] }[] }>("POST", `${this.root}:commit`, body);
    return (res?.writeResults ?? []).map((r) => (r.transformResults ?? []).map(decode));
  }

  /** Documents of one collection, ordered by one field. */
  async list(collection: string, orderBy: string, direction: "ASCENDING" | "DESCENDING", limit: number): Promise<{ id: string; fields: Fields }[]> {
    const res = await this.call<{ document?: { name: string; fields?: Record<string, FsValue> } }[]>("POST", `${this.root}:runQuery`, {
      structuredQuery: { from: [{ collectionId: collection }], orderBy: [{ field: { fieldPath: orderBy }, direction }], limit },
    });
    return (res ?? []).flatMap((r) => (r.document ? [{ id: r.document.name.slice(r.document.name.lastIndexOf("/") + 1), fields: decodeFields(r.document.fields ?? {}) }] : []));
  }
}

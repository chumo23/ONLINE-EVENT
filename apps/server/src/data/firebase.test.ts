import { afterEach, describe, expect, it, vi } from "vitest";
import { firebaseStore } from "./firebase";
import { decode, encode, Firestore, FirestoreError, type Fields, type Write } from "./firestoreRest";
import { EmailTakenError } from "./types";

/** In-memory stand-in with the same semantics the store relies on (preconditions, increments, ordering). */
class FakeFirestore {
  docs = new Map<string, Fields>();
  async get(path: string) {
    const d = this.docs.get(path);
    return d ? structuredClone(d) : null;
  }
  async commit(writes: Write[]) {
    const next = new Map(this.docs);
    const results: unknown[][] = [];
    for (const w of writes) {
      if ("delete" in w) {
        next.delete(w.delete);
        results.push([]);
      } else if ("set" in w) {
        if (w.mustNotExist && next.has(w.set)) throw new FirestoreError(409, "ALREADY_EXISTS", w.set);
        next.set(w.set, structuredClone(w.data));
        results.push([]);
      } else {
        if (w.mustExist && !next.has(w.update)) throw new FirestoreError(404, "NOT_FOUND", w.update);
        const doc: Fields = { ...(next.get(w.update) ?? {}) };
        for (const [k, v] of Object.entries(w.data)) if (v !== undefined) doc[k] = v;
        const out: unknown[] = [];
        for (const [k, n] of Object.entries(w.increment ?? {})) out.push((doc[k] = Number(doc[k] ?? 0) + n));
        next.set(w.update, doc);
        results.push(out);
      }
    }
    this.docs = next;
    return results;
  }
  async list(collection: string, orderBy: string, direction: string, limit: number) {
    const rows = [...this.docs].filter(([p]) => p.split("/").length === 2 && p.startsWith(`${collection}/`)).map(([p, fields]) => ({ id: p.split("/")[1]!, fields }));
    const key = (f: Fields) => (f[orderBy] instanceof Date ? (f[orderBy] as Date).getTime() : Number(f[orderBy]));
    rows.sort((a, b) => (direction === "ASCENDING" ? key(a.fields) - key(b.fields) : key(b.fields) - key(a.fields)));
    return rows.slice(0, limit);
  }
}

const make = () => {
  const fake = new FakeFirestore();
  return { fake, store: firebaseStore(fake as unknown as Firestore) };
};

describe("Firestore values", () => {
  it("round-trips the types we store", () => {
    const d = new Date("2026-12-19T10:00:00.000Z");
    const v = { s: "hi", i: 3, f: 1.5, b: true, n: null, d, buf: Buffer.from("abc"), arr: [1, "x"], obj: { a: { b: 2 } } };
    expect(decode(encode(v))).toEqual(v);
    expect(encode(7)).toEqual({ integerValue: "7" });
    expect(encode(d)).toEqual({ timestampValue: "2026-12-19T10:00:00.000Z" });
  });
});

describe("Firebase data store", () => {
  it("creates users with unique emails and finds them", async () => {
    const { store } = make();
    const u = await store.users.create({ email: "a@gmail.com", passwordHash: "h", role: "user", lastLoginAt: null });
    expect(await store.users.byEmail("a@gmail.com")).toEqual(u);
    expect(await store.users.byId(u.id)).toEqual(u);
    await expect(store.users.create({ email: "a@gmail.com", passwordHash: "x", role: "user", lastLoginAt: null })).rejects.toBeInstanceOf(EmailTakenError);
    expect(await store.users.byEmail("nobody@gmail.com")).toBeNull();
    expect(await store.users.byId("../evil")).toBeNull();
  });

  it("updates role, password and token version", async () => {
    const { store } = make();
    const u = await store.users.create({ email: "a@gmail.com", passwordHash: "h", role: "user", lastLoginAt: null });
    const r = await store.users.update(u.id, { role: "coadmin" });
    expect(r.role).toBe("coadmin");
    expect(r.passwordHash).toBe("h");
    const p = await store.users.update(u.id, { passwordHash: "h2", bumpTokenVersion: true });
    expect([p.passwordHash, p.tokenVersion, p.role]).toEqual(["h2", 1, "coadmin"]);
    await expect(store.users.update("missing", { role: "user" })).rejects.toThrow();
  });

  it("lists users oldest first", async () => {
    const { store } = make();
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    await store.users.create({ email: "first@gmail.com", passwordHash: "h", role: "user", lastLoginAt: null });
    vi.setSystemTime(2000);
    await store.users.create({ email: "second@gmail.com", passwordHash: "h", role: "user", lastLoginAt: null });
    vi.useRealTimers();
    expect((await store.users.list(10)).map((u) => u.email)).toEqual(["first@gmail.com", "second@gmail.com"]);
  });

  it("stores, counts and removes email codes", async () => {
    const { store } = make();
    const exp = new Date(Date.now() + 60_000);
    await store.codes.put("a@gmail.com", "reset", "hash", exp);
    await store.codes.addAttempt("a@gmail.com", "reset");
    await store.codes.addAttempt("a@gmail.com", "reset");
    expect(await store.codes.get("a@gmail.com", "reset")).toMatchObject({ codeHash: "hash", attempts: 2, expiresAt: exp });
    expect(await store.codes.get("a@gmail.com", "signup")).toBeNull();
    await store.codes.put("a@gmail.com", "reset", "hash2", exp); // a new code resets attempts
    expect((await store.codes.get("a@gmail.com", "reset"))!.attempts).toBe(0);
    await store.codes.remove("a@gmail.com", "reset");
    expect(await store.codes.get("a@gmail.com", "reset")).toBeNull();
  });

  it("numbers map releases and keeps the draft", async () => {
    const { store, fake } = make();
    expect(await store.maps.latest()).toBeNull();
    const big = { name: "Town", objects: Array.from({ length: 900 }, (_, i) => ({ id: `o${i}`, position: { x: i, y: 0, z: 0 - i } })) };
    expect((await store.maps.release(big)).version).toBe(1);
    expect((await store.maps.release({ ...big, name: "Town 2" })).version).toBe(2);
    const latest = await store.maps.latest();
    expect(latest!.version).toBe(2);
    expect(latest!.doc).toEqual({ ...big, name: "Town 2" });
    expect((fake.docs.get("mapReleases/00000002")!.gz as Buffer).length).toBeLessThan(JSON.stringify(big).length / 3);
    expect(await store.maps.draft()).toBeNull();
    await store.maps.saveDraft(big);
    expect(await store.maps.draft()).toEqual(big);
  });

  it("settings and uploads", async () => {
    const { store } = make();
    await store.settings.set("event", { name: "Snow Town", days: [1, 2] });
    await store.settings.set("mapSeedHash", "abc");
    const got = await store.settings.get(["event", "mapSeedHash", "missing"]);
    expect(got.get("event")).toEqual({ name: "Snow Town", days: [1, 2] });
    expect(got.get("mapSeedHash")).toBe("abc");
    expect(got.has("missing")).toBe(false);
    await store.uploads.add({ id: "k1.png", originalName: "poster.png", mime: "image/png", size: 10, url: "/uploads/k1.png" });
    expect((await store.uploads.list(5))[0]).toMatchObject({ id: "k1.png", originalName: "poster.png", size: 10 });
  });
});

describe("Firestore REST requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends commits in the documented format (emulator, no key)", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, body: init.body ? JSON.parse(init.body as string) : null });
        return new Response(JSON.stringify({ writeResults: [{ transformResults: [{ integerValue: "5" }] }] }), { status: 200 });
      }),
    );
    const fs = new Firestore("demo", null, "127.0.0.1:8080");
    const res = await fs.commit([{ update: "counters/mapRelease", data: {}, increment: { next: 1 } }]);
    expect(res).toEqual([[5]]);
    expect(calls[0]!.url).toBe("http://127.0.0.1:8080/v1/projects/demo/databases/(default)/documents:commit");
    expect(calls[0]!.body).toEqual({
      writes: [
        {
          update: { name: "projects/demo/databases/(default)/documents/counters/mapRelease", fields: {} },
          updateMask: { fieldPaths: [] },
          updateTransforms: [{ fieldPath: "next", increment: { integerValue: "1" } }],
        },
      ],
    });
  });

  it("turns a missing document into null and errors into FirestoreError", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response("{}", { status: 404 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ error: { status: "ALREADY_EXISTS", message: "exists" } }), { status: 409 })),
    );
    const fs = new Firestore("demo", null, "127.0.0.1:8080");
    expect(await fs.get("users/x")).toBeNull();
    await expect(fs.commit([{ set: "users/x", data: {}, mustNotExist: true }])).rejects.toMatchObject({ status: "ALREADY_EXISTS" });
  });
});

describe("Firebase key from the environment", () => {
  afterEach(() => vi.unstubAllEnvs());
  const key = { type: "service_account", project_id: "p1", client_email: "x@p1.iam.gserviceaccount.com", private_key: "-----BEGIN PRIVATE KEY-----\nAAA\n-----END PRIVATE KEY-----\n" };

  it("reads the key JSON, its base64, and fixes escaped line breaks", async () => {
    const { loadServiceAccount } = await import("./firebaseKey");
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT", "");
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", JSON.stringify(key));
    expect(loadServiceAccount()).toEqual({ project_id: "p1", client_email: key.client_email, private_key: key.private_key });
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", Buffer.from(JSON.stringify(key)).toString("base64"));
    expect(loadServiceAccount()!.project_id).toBe("p1");
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", JSON.stringify({ ...key, private_key: key.private_key.replace(/\n/g, "\\n") }));
    expect(loadServiceAccount()!.private_key).toBe(key.private_key);
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", "{not json");
    expect(() => loadServiceAccount()).toThrow(/not valid JSON/);
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", JSON.stringify({ project_id: "p1" }));
    expect(() => loadServiceAccount()).toThrow(/not a Firebase service account key/);
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", "");
    expect(loadServiceAccount()).toBeNull();
  });
});

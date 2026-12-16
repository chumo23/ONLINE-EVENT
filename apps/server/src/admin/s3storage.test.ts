import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { S3Storage, s3ConfigFromEnv } from "../storage";

/** A fake S3 endpoint: keeps objects in memory and records each request's headers. */
const objects = new Map<string, Buffer>();
const seen: IncomingMessage["headers"][] = [];
const server = createServer((req, res) => {
  seen.push(req.headers);
  if (!String(req.headers.authorization ?? "").startsWith("AWS4-HMAC-SHA256 Credential=key/")) return res.writeHead(403).end();
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    if (req.method === "PUT") {
      objects.set(req.url!, Buffer.concat(chunks));
      return res.writeHead(200).end();
    }
    const obj = objects.get(req.url!);
    if (!obj) return res.writeHead(404).end();
    res.writeHead(200, { "content-length": obj.length }).end(obj);
  });
});
let endpoint = "";

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

describe("S3Storage", () => {
  it("uploads with a signed PUT and reads it back", async () => {
    const s = new S3Storage({ endpoint, bucket: "ves", prefix: "uploads/", accessKeyId: "key", secretAccessKey: "secret", region: "auto" });
    const bytes = Buffer.from("%PDF-1.4 test");
    const { key, url } = await s.save(bytes, "pdf");
    expect(url).toBe(`/uploads/${key}`);
    expect([...objects.keys()]).toContain(`/ves/uploads/${key}`);
    expect(seen.at(-1)!["x-amz-content-sha256"]).toMatch(/^[a-f0-9]{64}$/);

    const file = await s.open(key);
    expect(file?.size).toBe(bytes.length);
    const chunks: Buffer[] = [];
    for await (const c of file!.stream) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe("%PDF-1.4 test");
  });

  it("returns null for unknown or malformed keys", async () => {
    const s = new S3Storage({ endpoint, bucket: "ves", accessKeyId: "key", secretAccessKey: "secret", region: "auto" });
    expect(await s.open("0123456789abcdef01234567.png")).toBeNull();
    expect(await s.open("../../etc/passwd")).toBeNull();
  });
});

describe("s3ConfigFromEnv", () => {
  it("uses the local folder when nothing is set", () => {
    expect(s3ConfigFromEnv({})).toBeNull();
  });
  it("refuses a half configuration", () => {
    expect(() => s3ConfigFromEnv({ S3_BUCKET: "x" })).toThrow(/S3_ENDPOINT/);
  });
  it("defaults the region to auto (R2)", () => {
    const cfg = s3ConfigFromEnv({ S3_ENDPOINT: "https://a.r2.cloudflarestorage.com", S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" });
    expect(cfg?.region).toBe("auto");
  });
});

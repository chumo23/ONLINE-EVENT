import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { sha256Hex, signRequest, type SigV4Credentials } from "./s3";

/**
 * Where uploaded files live (SPEC: local ./uploads in development, swappable for S3/R2).
 * A new adapter only has to implement these three methods; files are addressed by the
 * public URL path the adapter returns (stored in the map's bulletin props).
 */
export interface StorageAdapter {
  save(bytes: Buffer, ext: string): Promise<{ key: string; url: string }>;
  /** A readable stream for a key, or null if it does not exist. Served at /uploads/:key (same origin). */
  open(key: string): Promise<{ stream: Readable; size: number } | null>;
  /** Shown in the startup log. */
  describe(): string;
}

/** Keys are random hex + a known extension, so they are safe as file names and URLs. */
export const STORAGE_KEY_RE = /^[a-f0-9]{24}\.(png|jpg|gif|webp|pdf)$/;

export class LocalStorage implements StorageAdapter {
  constructor(
    private dir: string,
    private urlPrefix = "/uploads/",
  ) {
    mkdirSync(dir, { recursive: true });
  }
  async save(bytes: Buffer, ext: string) {
    const key = `${randomBytes(12).toString("hex")}.${ext}`;
    await writeFile(join(this.dir, key), bytes, { flag: "wx" });
    return { key, url: this.urlPrefix + key };
  }
  async open(key: string) {
    if (!STORAGE_KEY_RE.test(key)) return null;
    const file = join(this.dir, key);
    if (!existsSync(file)) return null;
    return { stream: createReadStream(file), size: statSync(file).size };
  }
  describe() {
    return `local folder ${this.dir}`;
  }
}

export interface S3Config extends SigV4Credentials {
  /** e.g. https://<account-id>.r2.cloudflarestorage.com (R2) or https://s3.<region>.amazonaws.com */
  endpoint: string;
  bucket: string;
  /** Optional folder inside the bucket, e.g. "uploads/". */
  prefix?: string;
}

/**
 * S3-compatible object storage (Cloudflare R2, AWS S3, MinIO…). The bucket stays private:
 * files are still served by this server at /uploads/:key (same origin, which the bulletin
 * viewer requires), and the immutable cache headers let a CDN in front cache them forever.
 */
export class S3Storage implements StorageAdapter {
  constructor(
    private cfg: S3Config,
    private urlPrefix = "/uploads/",
  ) {}

  private url(key: string) {
    return new URL(`${this.cfg.endpoint.replace(/\/+$/, "")}/${this.cfg.bucket}/${this.cfg.prefix ?? ""}${key}`);
  }

  async save(bytes: Buffer, ext: string) {
    const key = `${randomBytes(12).toString("hex")}.${ext}`;
    const url = this.url(key);
    const headers = signRequest({
      method: "PUT",
      url,
      headers: { "content-type": MIME_BY_EXT[ext] ?? "application/octet-stream", "content-length": String(bytes.length) },
      payloadHash: sha256Hex(bytes),
      credentials: this.cfg,
    });
    const res = await fetch(url, { method: "PUT", headers, body: new Uint8Array(bytes) });
    if (!res.ok) throw new Error(`object storage PUT failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return { key, url: this.urlPrefix + key };
  }

  async open(key: string) {
    if (!STORAGE_KEY_RE.test(key)) return null;
    const url = this.url(key);
    const headers = signRequest({ method: "GET", url, payloadHash: sha256Hex(""), credentials: this.cfg });
    const res = await fetch(url, { headers });
    if (res.status === 404 || res.status === 403) return null;
    if (!res.ok || !res.body) throw new Error(`object storage GET failed: HTTP ${res.status}`);
    return { stream: Readable.fromWeb(res.body as WebReadableStream), size: Number(res.headers.get("content-length") ?? 0) };
  }

  describe() {
    return `S3-compatible bucket "${this.cfg.bucket}" at ${new URL(this.cfg.endpoint).host}`;
  }
}

/** S3 settings from the environment, or null to use the local folder. */
export function s3ConfigFromEnv(env: NodeJS.ProcessEnv = process.env): S3Config | null {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env;
  if (!S3_ENDPOINT && !S3_BUCKET) return null;
  const missing = Object.entries({ S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) throw new Error(`object storage is half configured, missing: ${missing.join(", ")}`);
  return {
    endpoint: S3_ENDPOINT!,
    bucket: S3_BUCKET!,
    accessKeyId: S3_ACCESS_KEY_ID!,
    secretAccessKey: S3_SECRET_ACCESS_KEY!,
    region: env.S3_REGION || "auto",
    prefix: env.S3_PREFIX || "",
  };
}

const UPLOAD_DIR = process.env.UPLOAD_DIR || fileURLToPath(new URL("../uploads", import.meta.url));
const s3 = s3ConfigFromEnv();
export const storage: StorageAdapter = s3 ? new S3Storage(s3) : new LocalStorage(UPLOAD_DIR);

/** Detects the file type from its first bytes (never trust the browser's mime type). */
export function sniffUpload(b: Buffer): { ext: string; mime: string; fileType: "image" | "pdf" } | null {
  const starts = (sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: "png", mime: "image/png", fileType: "image" };
  if (starts([0xff, 0xd8, 0xff])) return { ext: "jpg", mime: "image/jpeg", fileType: "image" };
  if (starts([0x47, 0x49, 0x46, 0x38])) return { ext: "gif", mime: "image/gif", fileType: "image" };
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return { ext: "webp", mime: "image/webp", fileType: "image" };
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return { ext: "pdf", mime: "application/pdf", fileType: "pdf" };
  return null; // SVG is refused on purpose: it can carry scripts.
}

export const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
};
